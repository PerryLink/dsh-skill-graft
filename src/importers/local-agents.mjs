/**
 * @module dsh-skill-graft/importers/local-agents
 * Read-only multi-source local scanner for ~/.claude/skills, ~/.agents/skills,
 * nested **\/SKILL.md repos (depth <= 4), Cursor .cursor/rules/*.mdc,
 * and Claude Code plugin bundles (unpacking skills/ + commands/ while quarantining hooks/bin/).
 */

import { readdir, access, readFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const SKIP_DIRS = new Set(['.git', 'node_modules', '__pycache__', '.venv', 'dist', 'build'])
const SKILL_ENTRY_NAMES = ['SKILL.md', 'skill.md', 'skills.md']

async function exists(p) {
  try {
    await access(p)
    return true
  } catch {
    return false
  }
}

/**
 * Recursively discover nested `SKILL.md` directories up to `maxDepth` (default 4).
 * Fixes DSH native `dsh-skill-filesystem`'s 1-level depth limit.
 *
 * @param {string} rootDir
 * @param {{ maxDepth?: number, sourceType?: string }} [options]
 */
export async function discoverNestedSkills(rootDir, options = {}) {
  const maxDepth = options.maxDepth ?? 4
  const sourceType = options.sourceType || 'local'
  const found = []

  if (!(await exists(rootDir))) return found

  async function walk(curDir, depth) {
    if (depth > maxDepth) return
    let entries
    try {
      entries = await readdir(curDir, { withFileTypes: true })
    } catch {
      return
    }

    for (const candidate of SKILL_ENTRY_NAMES) {
      const hit = entries.find((e) => e.isFile() && e.name === candidate)
      if (hit) {
        found.push({
          name: path.basename(curDir),
          skillDir: curDir,
          entryFile: hit.name,
          sourceType,
          relPath: path.relative(rootDir, curDir) || '.',
        })
        return
      }
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || SKIP_DIRS.has(entry.name)) continue
      await walk(path.join(curDir, entry.name), depth + 1)
    }
  }

  await walk(rootDir, 0)
  return found
}

/**
 * Discover Cursor `.cursor/rules/*.mdc` passive rule files.
 * @param {string} projectDir
 */
export async function discoverCursorRules(projectDir) {
  const rulesDir = path.join(projectDir, '.cursor', 'rules')
  const found = []
  if (!(await exists(rulesDir))) return found

  const entries = await readdir(rulesDir, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.mdc')) continue
    found.push({
      name: entry.name.replace(/\.mdc$/i, ''),
      skillDir: rulesDir,
      entryFile: entry.name,
      sourceType: 'cursor-mdc',
      relPath: `.cursor/rules/${entry.name}`,
    })
  }
  return found
}

/**
 * Discover `.mdc` rule files placed directly in a directory (for `local:<dir>` imports).
 * @param {string} dir
 */
export async function discoverMdcFiles(dir) {
  const found = []
  if (!(await exists(dir))) return found

  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return found
  }
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.mdc')) continue
    found.push({
      name: entry.name.replace(/\.mdc$/i, ''),
      skillDir: dir,
      entryFile: entry.name,
      sourceType: 'cursor-mdc',
      relPath: entry.name,
    })
  }
  return found
}

/**
 * Unpack a Claude Code plugin bundle directory safely:
 * extracts portable `skills/` and `commands/` while explicitly reporting
 * excluded host-locked surfaces (`hooks/`, `monitors/`, `bin/`, `workflows/`, `lspServers/`).
 *
 * @param {string} pluginDir
 */
export async function inspectClaudePluginBundle(pluginDir) {
  const manifestPath = path.join(pluginDir, '.claude-plugin', 'plugin.json')
  let manifest = null
  if (await exists(manifestPath)) {
    try {
      manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    } catch {
      manifest = null
    }
  }

  const skills = await discoverNestedSkills(path.join(pluginDir, 'skills'), {
    maxDepth: 3,
    sourceType: 'claude-plugin',
  })

  const commands = []
  const commandsDir = path.join(pluginDir, 'commands')
  if (await exists(commandsDir)) {
    const entries = await readdir(commandsDir, { withFileTypes: true })
    for (const e of entries) {
      if (e.isFile() && e.name.toLowerCase().endsWith('.md')) {
        commands.push({
          name: e.name.replace(/\.md$/i, ''),
          skillDir: commandsDir,
          entryFile: e.name,
          sourceType: 'claude-command',
        })
      }
    }
  }

  const excludedSurfaces = []
  for (const risky of ['hooks', 'monitors', 'bin', 'workflows']) {
    if (await exists(path.join(pluginDir, risky))) {
      excludedSurfaces.push(risky)
    }
  }
  const hasMcp = await exists(path.join(pluginDir, '.mcp.json'))

  return {
    pluginName: manifest?.name || path.basename(pluginDir),
    skills,
    commands,
    hasMcp,
    excludedSurfaces,
  }
}

/**
 * Scan standard local external agent roots (read-only).
 * @param {{ homeDir?: string, projectDir?: string }} [opts]
 */
export async function scanLocalAgentRoots(opts = {}) {
  const home = opts.homeDir || os.homedir()
  const project = opts.projectDir || process.cwd()

  const roots = [
    { dir: path.join(home, '.claude', 'skills'), sourceType: 'claude-local' },
    { dir: path.join(project, '.claude', 'skills'), sourceType: 'claude-project' },
    { dir: path.join(home, '.agents', 'skills'), sourceType: 'agents-local' },
    { dir: path.join(home, '.codex', 'skills'), sourceType: 'codex-local' },
  ]

  const discovered = []
  for (const r of roots) {
    const hits = await discoverNestedSkills(r.dir, { maxDepth: 3, sourceType: r.sourceType })
    discovered.push(...hits)
  }

  const mdcRules = await discoverCursorRules(project)
  discovered.push(...mdcRules)
  return discovered
}
