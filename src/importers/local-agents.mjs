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
        // At depth 0 (repo root), still descend so monorepos with both a root SKILL.md
        // and nested sub-skills (e.g. skills/*/SKILL.md) do not shadow their sub-skills.
        if (depth > 0) return
        break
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
 * Discover Trae `.trae/rules/*.md` passive rule files.
 * @param {string} projectDir
 */
export async function discoverTraeRules(projectDir) {
  const rulesDir = path.join(projectDir, '.trae', 'rules')
  const found = []
  if (!(await exists(rulesDir))) return found

  let entries
  try {
    entries = await readdir(rulesDir, { withFileTypes: true })
  } catch {
    return found
  }
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue
    found.push({
      name: entry.name.replace(/\.md$/i, ''),
      skillDir: rulesDir,
      entryFile: entry.name,
      sourceType: 'trae-rule',
      relPath: `.trae/rules/${entry.name}`,
    })
  }
  return found
}

/**
 * Discover Windsurf `.windsurf/rules/*.md` and legacy `.windsurfrules` passive rule files.
 * @param {string} projectDir
 */
export async function discoverWindsurfRules(projectDir) {
  const found = []
  const rulesDir = path.join(projectDir, '.windsurf', 'rules')
  if (await exists(rulesDir)) {
    let entries
    try {
      entries = await readdir(rulesDir, { withFileTypes: true })
    } catch {
      entries = []
    }
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue
      found.push({
        name: entry.name.replace(/\.md$/i, ''),
        skillDir: rulesDir,
        entryFile: entry.name,
        sourceType: 'windsurf-rule',
        relPath: `.windsurf/rules/${entry.name}`,
      })
    }
  }
  const legacyFile = path.join(projectDir, '.windsurfrules')
  if (await exists(legacyFile)) {
    found.push({
      name: 'windsurfrules',
      skillDir: projectDir,
      entryFile: '.windsurfrules',
      sourceType: 'windsurf-rule',
      relPath: '.windsurfrules',
    })
  }
  return found
}

/**
 * Unpack a Claude Code or Agent Plugins 1.0/1.1 plugin bundle directory safely:
 * supports both `.claude-plugin/plugin.json` and root `plugin.json`,
 * extracts portable `skills/` and `commands/`, and explicitly reports
 * excluded host-locked surfaces (`hooks/`, `monitors/`, `bin/`, `workflows/`)
 * as well as `agents/` handoff presence for downstream bridges.
 *
 * @param {string} pluginDir
 */
export async function inspectClaudePluginBundle(pluginDir) {
  const claudeManifestPath = path.join(pluginDir, '.claude-plugin', 'plugin.json')
  const rootManifestPath = path.join(pluginDir, 'plugin.json')
  const hasClaudeManifest = await exists(claudeManifestPath)
  const hasRootManifest = await exists(rootManifestPath)

  const manifestFormat =
    hasClaudeManifest && hasRootManifest
      ? 'dual'
      : hasClaudeManifest
        ? 'claude-plugin'
        : hasRootManifest
          ? 'agent-plugin-v1'
          : 'none'

  const manifestPath = hasClaudeManifest ? claudeManifestPath : hasRootManifest ? rootManifestPath : null
  let manifest = null
  if (manifestPath) {
    try {
      manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    } catch {
      manifest = null
    }
  }

  const skillsRel = typeof manifest?.skills === 'string' && manifest.skills.trim() ? manifest.skills.trim() : 'skills'
  const commandsRel = typeof manifest?.commands === 'string' && manifest.commands.trim() ? manifest.commands.trim() : 'commands'
  const sourceType = manifestFormat === 'agent-plugin-v1' ? 'agent-plugin-v1' : 'claude-plugin'

  const skills = await discoverNestedSkills(path.join(pluginDir, skillsRel), {
    maxDepth: 3,
    sourceType,
  })

  const commands = []
  const commandsDir = path.join(pluginDir, commandsRel)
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
  const hasMcp =
    (await exists(path.join(pluginDir, '.mcp.json'))) ||
    Boolean(manifest?.mcpServers && typeof manifest.mcpServers === 'object')
  const hasAgents =
    (await exists(path.join(pluginDir, 'agents'))) ||
    Boolean(manifest?.agents)
  const hasHooks = excludedSurfaces.includes('hooks') || Boolean(manifest?.hooks)

  return {
    pluginName: manifest?.name || path.basename(pluginDir),
    manifestFormat,
    manifestPath,
    skills,
    commands,
    hasMcp,
    hasAgents,
    hasHooks,
    excludedSurfaces,
  }
}

/**
 * Scan standard local external agent roots (read-only).
 * Covers Claude, Agents, Codex, OpenCode, Qwen, Trae, Gemini, Pi skills
 * plus Cursor (.mdc), Trae (.trae/rules/*.md), and Windsurf (.windsurf/rules/*.md, .windsurfrules) passive rules.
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
    { dir: path.join(home, '.opencode', 'skills'), sourceType: 'opencode-local' },
    { dir: path.join(project, '.opencode', 'skills'), sourceType: 'opencode-project' },
    { dir: path.join(home, '.qwen', 'skills'), sourceType: 'qwen-local' },
    { dir: path.join(project, '.qwen', 'skills'), sourceType: 'qwen-project' },
    { dir: path.join(home, '.trae', 'skills'), sourceType: 'trae-local' },
    { dir: path.join(project, '.trae', 'skills'), sourceType: 'trae-project' },
    { dir: path.join(home, '.gemini', 'skills'), sourceType: 'gemini-local' },
    { dir: path.join(project, '.gemini', 'skills'), sourceType: 'gemini-project' },
    { dir: path.join(home, '.pi', 'skills'), sourceType: 'pi-local' },
    { dir: path.join(project, '.pi', 'skills'), sourceType: 'pi-project' },
  ]

  const discovered = []
  for (const r of roots) {
    const hits = await discoverNestedSkills(r.dir, { maxDepth: 3, sourceType: r.sourceType })
    discovered.push(...hits)
  }

  const mdcRules = await discoverCursorRules(project)
  const traeRules = await discoverTraeRules(project)
  const windsurfRules = await discoverWindsurfRules(project)
  discovered.push(...mdcRules, ...traeRules, ...windsurfRules)
  return discovered
}
