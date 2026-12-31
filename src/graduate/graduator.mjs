/**
 * @module dsh-skill-graft/graduate/graduator
 * Tier-2 Graduation Engine (`/graft graduate <name> <outputDir> [--mask]`):
 * - Tracks 7-day invocation & script telemetry with optional disk persistence (`telemetry.json`)
 * - Extracts CLI flags from bundled scripts (`argparse` / `--flag`)
 * - Copies bundled `scripts/` & `SKILL.md` and scaffolds a runnable DSH 0.4.x native `dsh.bundle`
 * - Optionally marks `graduatedBundle` in `dsh-skills-lock.json` when `--mask` is requested
 */

import { mkdir, writeFile, readFile, readdir, copyFile, access } from 'node:fs/promises'
import path from 'node:path'
import { toKebabCase } from '../normalizer/frontmatter.mjs'
import { readLockfile, writeLockfile, writeFileAtomic } from '../lockfile/hasher.mjs'

async function pathExists(p) {
  try {
    await access(p)
    return true
  } catch {
    return false
  }
}

/**
 * 7-day telemetry tracker for graduation recommendations, with optional disk persistence.
 * @param {{ persistencePath?: string | null }} [options]
 */
export function createSkillTelemetry(options = {}) {
  const persistencePath = typeof options.persistencePath === 'string' && options.persistencePath ? options.persistencePath : null
  const events = []
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000
  let saveTimer = null

  function prune(now = Date.now()) {
    const cutoff = now - SEVEN_DAYS_MS
    while (events.length > 0 && events[0].ts < cutoff) events.shift()
  }

  async function saveNow() {
    if (!persistencePath) return
    prune()
    try {
      await writeFileAtomic(persistencePath, `${JSON.stringify({ version: 1, events }, null, 2)}\n`, 0o600)
    } catch {
      // Never fail tool execution on telemetry persistence errors
    }
  }

  function scheduleSave() {
    if (!persistencePath) return
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      saveNow()
    }, 100)
    if (typeof saveTimer.unref === 'function') saveTimer.unref()
  }

  async function load() {
    if (!persistencePath) return 0
    try {
      const raw = await readFile(persistencePath, 'utf8')
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed?.events)) {
        events.length = 0
        for (const ev of parsed.events) {
          if (ev && typeof ev.skillName === 'string' && typeof ev.ts === 'number') {
            events.push({ skillName: ev.skillName, kind: ev.kind === 'script' ? 'script' : 'invoke', ts: ev.ts })
          }
        }
        events.sort((a, b) => a.ts - b.ts)
        prune()
      }
      return events.length
    } catch {
      return 0
    }
  }

  function record(skillName, kind = 'invoke', now = Date.now()) {
    prune(now)
    events.push({ skillName, kind, ts: now })
    scheduleSave()
  }

  function statsFor(skillName, now = Date.now()) {
    prune(now)
    let invokes7d = 0
    let scripts7d = 0
    for (const e of events) {
      if (e.skillName !== skillName) continue
      if (e.kind === 'script') scripts7d++
      else invokes7d++
    }
    return { invokes7d, scripts7d }
  }

  function recommendGraduations({ callThreshold = 20, scriptThreshold = 10, now = Date.now() } = {}) {
    prune(now)
    const names = new Set(events.map((e) => e.skillName))
    const recs = []
    for (const skillName of names) {
      const st = statsFor(skillName, now)
      if (st.invokes7d >= callThreshold || st.scripts7d >= scriptThreshold) {
        recs.push({ skillName, ...st })
      }
    }
    return recs
  }

  function dispose() {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
  }

  return { record, statsFor, recommendGraduations, load, flush: saveNow, dispose }
}

/**
 * Best-effort static extraction of CLI flag names from Python argparse / Node scripts.
 * @param {string} scriptText
 * @returns {string[]}
 */
export function extractCliFlagsFromScript(scriptText) {
  const flags = new Set()
  for (const m of String(scriptText ?? '').matchAll(/--([a-zA-Z][a-zA-Z0-9_-]{1,32})/g)) {
    const flag = m[1].replace(/-/g, '_')
    if (flag !== 'help' && flag !== 'version') flags.add(flag)
  }
  return [...flags]
}

/**
 * Generate a standalone runnable DSH 0.4.x native `dsh.bundle` from a grafted skill.
 * Copies bundled `scripts/` (and `SKILL.md` reference) into `outputDir`.
 * Only masks the grafted duplicate in `dsh-skills-lock.json` when `maskGrafted === true`.
 *
 * @param {{
 *   skillName: string,
 *   skillDir: string,
 *   outputDir: string,
 *   lockfilePath?: string,
 *   packageName?: string,
 *   maskGrafted?: boolean,
 * }} opts
 */
export async function graduateSkillToNativeBundle(opts) {
  const kebab = toKebabCase(opts.skillName)
  const pkgName = opts.packageName || `dsh-${kebab}`
  const toolName = kebab.replace(/-/g, '_')
  const cordisId = `perrylink-${kebab}`

  await mkdir(path.join(opts.outputDir, 'src'), { recursive: true })
  await mkdir(path.join(opts.outputDir, 'test'), { recursive: true })

  // Copy SKILL.md reference if present
  const srcSkillMd = path.join(opts.skillDir, 'SKILL.md')
  let copiedSkillMd = false
  if (await pathExists(srcSkillMd)) {
    await copyFile(srcSkillMd, path.join(opts.outputDir, 'SKILL.md'))
    copiedSkillMd = true
  }

  // Copy bundled scripts/ and extract CLI flags
  const discoveredFlags = new Set()
  const copiedScripts = []
  try {
    const scriptsDir = path.join(opts.skillDir, 'scripts')
    const entries = await readdir(scriptsDir, { withFileTypes: true })
    const scriptFiles = entries.filter((e) => e.isFile()).sort((a, b) => a.name.localeCompare(b.name))
    if (scriptFiles.length > 0) {
      await mkdir(path.join(opts.outputDir, 'scripts'), { recursive: true })
      for (const e of scriptFiles) {
        const srcPath = path.join(scriptsDir, e.name)
        const destPath = path.join(opts.outputDir, 'scripts', e.name)
        await copyFile(srcPath, destPath)
        copiedScripts.push(e.name)
        const content = await readFile(srcPath, 'utf8')
        for (const flag of extractCliFlagsFromScript(content)) discoveredFlags.add(flag)
      }
    }
  } catch {
    // No scripts directory
  }

  const primaryScript = copiedScripts[0] ?? null
  const propEntries = [...discoveredFlags].map(
    (f) => `        ${JSON.stringify(f)}: { type: 'string', description: 'CLI option --${f.replace(/_/g, '-')}.' },`,
  )
  if (propEntries.length === 0) {
    propEntries.push(`        input: { type: 'string', description: 'Primary input payload for ${kebab}.' },`)
  }

  const capabilities = primaryScript ? ['tools:register', 'subprocess'] : ['tools:register']
  // package.json#files must mirror the artifacts actually written to outputDir:
  // .mdc-only sources have no SKILL.md, while script-bearing skills always have scripts/.
  const pkgFiles = ['src']
  if (copiedScripts.length > 0) pkgFiles.push('scripts')
  pkgFiles.push('cordis.patch.yml')
  if (copiedSkillMd) pkgFiles.push('SKILL.md')

  const pkgJson = {
    name: pkgName,
    version: '0.1.0',
    description: `Graduated DSH 0.4.x native plugin promoted from grafted skill "${kebab}".`,
    license: 'Apache-2.0',
    type: 'module',
    main: './src/index.mjs',
    exports: {
      '.': './src/index.mjs',
      './cordis.patch.yml': './cordis.patch.yml',
      './package.json': './package.json',
    },
    files: pkgFiles,
    keywords: ['dsh-plugin', 'deepseek-harness', 'cordis-plugin', 'graduated-skill'],
    engines: {
      node: '^24.22.3 || >=26.13.1',
      dsh: '^0.4.1-alpha.1',
    },
    dsh: {
      manifestVersion: 1,
      bundle: { patch: './cordis.patch.yml' },
      capabilities,
      labels: [],
    },
    scripts: { test: 'node --test test/*.test.mjs' },
  }

  const patchYml = `# SPDX-License-Identifier: Apache-2.0\n- insert:\n    - id: ${cordisId}\n      name: ${pkgName}\n`

  const runnerImports = primaryScript
    ? `import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const execFileAsync = promisify(execFile)
const HERE = path.dirname(fileURLToPath(import.meta.url))
const PRIMARY_SCRIPT = path.resolve(HERE, '..', 'scripts', ${JSON.stringify(primaryScript)})
const INTERPRETERS = {
  '.py': { cmd: process.platform === 'win32' ? 'python' : 'python3', prefix: [] },
  '.mjs': { cmd: 'node', prefix: [] },
  '.js': { cmd: 'node', prefix: [] },
  '.sh': { cmd: 'bash', prefix: [] },
  '.ps1': { cmd: process.platform === 'win32' ? 'powershell.exe' : 'pwsh', prefix: ['-NoProfile', '-NonInteractive', '-File'] },
}

function buildScrubbedEnv() {
  const env = {
    PATH: process.env.PATH || '',
    LANG: process.env.LANG || 'C.UTF-8',
    HOME: process.env.HOME || '',
    USERPROFILE: process.env.USERPROFILE || '',
    TMPDIR: process.env.TMPDIR || '',
    TEMP: process.env.TEMP || '',
    TMP: process.env.TMP || '',
  }
  if (process.platform === 'win32') {
    if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot
    if (process.env.COMSPEC) env.COMSPEC = process.env.COMSPEC
    if (process.env.PATHEXT) env.PATHEXT = process.env.PATHEXT
  }
  return env
}

function buildCliArgs(input) {
  const args = []
  for (const [k, v] of Object.entries(input ?? {})) {
    if (v === undefined || v === null || v === '') continue
    args.push('--' + k.replace(/_/g, '-'), String(v))
  }
  return args
}
`
    : ''

  const executeBody = primaryScript
    ? `      const ext = path.extname(PRIMARY_SCRIPT).toLowerCase()
      const interp = INTERPRETERS[ext] || { cmd: 'node', prefix: [] }
      const cliArgs = [...interp.prefix, PRIMARY_SCRIPT, ...buildCliArgs(input)]
      const env = buildScrubbedEnv()
      const subprocess = typeof ctx?.get === 'function' ? ctx.get('subprocess') : ctx?.subprocess
      if (typeof subprocess?.spawn === 'function') {
        const exe = typeof subprocess.resolveExecutable === 'function' ? await subprocess.resolveExecutable(interp.cmd) : interp.cmd
        const handle = subprocess.spawn({ argv: [exe, ...cliArgs], env, stdio: { stdin: 'ignore', stdout: { maxBytes: 1048576 }, stderr: { maxBytes: 1048576 } }, graceMs: 5000 })
        const outcome = await handle.done
        const out = String(handle?.collected?.stdout?.readFrom?.(0)?.text ?? '')
        const errText = String(handle?.collected?.stderr?.readFrom?.(0)?.text ?? '')
        const code = Number(outcome?.exitCode ?? 0)
        return { ok: code === 0, summary: (code === 0 ? out : errText || out).trim() || \`Exit \${code}\` }
      }
      const { stdout } = await execFileAsync(interp.cmd, cliArgs, { env, timeout: 30000 })
      return { ok: true, summary: String(stdout ?? '').trim() || 'OK' }`
    : `      return { ok: true, summary: \`Executed \${${JSON.stringify(toolName)}} with keys: \${Object.keys(input ?? {}).join(', ')}\` }`

  const indexMjs = `/**
 * Graduated DSH 0.4.x native plugin (${pkgName})
 * Generated by dsh-skill-graft /graft graduate.
 */
${runnerImports}
export const name = ${JSON.stringify(cordisId)}
export const inject = []

export function createNativeTool(ctx) {
  return {
    name: ${JSON.stringify(toolName)},
    description: ${JSON.stringify(`Native PTC-ready tool graduated from external skill ${kebab}.`)},
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
${propEntries.join('\n')}
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['ok', 'summary'],
        properties: {
          ok: { type: 'boolean' },
          summary: { type: 'string' },
        },
      },
      render: (_args, res) => [{ type: 'text', text: String(res?.summary ?? '') }],
    },
    isConcurrencySafe: () => ${primaryScript ? 'false' : 'true'},
    async execute(input) {
${executeBody}
    },
  }
}

export function apply(ctx) {
  if (typeof ctx?.inject === 'function') {
    ctx.inject(['tools'], (scope) => {
      const tools = typeof scope?.get === 'function' ? scope.get('tools') : scope?.tools
      if (typeof tools?.register !== 'function') return
      const dispose = tools.register(createNativeTool(ctx))
      if (typeof scope?.effect === 'function') scope.effect(() => dispose, '${cordisId}:tools')
    })
  }
}
`

  const smokeTest = `import test from 'node:test'
import assert from 'node:assert/strict'
import { createNativeTool, inject } from '../src/index.mjs'

test('${pkgName} tool contract passes strict v4.0 invariants', async () => {
  assert.ok(Array.isArray(inject))
  const tool = createNativeTool({})
  assert.ok(tool.description.length <= 200)
  assert.equal(tool.parameters.additionalProperties, false)
  assert.equal(tool.output.schema.additionalProperties, false)
  const blocks = tool.output.render({}, { ok: true, summary: 'ok' })
  assert.ok(Array.isArray(blocks) && blocks[0].type === 'text')
})
`

  await writeFile(path.join(opts.outputDir, 'package.json'), `${JSON.stringify(pkgJson, null, 2)}\n`, 'utf8')
  await writeFile(path.join(opts.outputDir, 'cordis.patch.yml'), patchYml, 'utf8')
  await writeFile(path.join(opts.outputDir, 'src', 'index.mjs'), indexMjs, 'utf8')
  await writeFile(path.join(opts.outputDir, 'test', 'smoke.test.mjs'), smokeTest, 'utf8')

  // Pack gate: every declared files entry must exist in the generated bundle.
  for (const rel of pkgFiles) {
    if (!(await pathExists(path.join(opts.outputDir, rel)))) {
      throw new Error(`GRADUATE_PACK_INCONSISTENT: package.json#files entry "${rel}" was not written under ${opts.outputDir}`)
    }
  }

  let masked = false
  if (opts.maskGrafted === true) {
    masked = true
    if (opts.lockfilePath) {
      const lock = await readLockfile(opts.lockfilePath)
      if (lock.skills[kebab]) {
        lock.skills[kebab].graduatedBundle = pkgName
        await writeLockfile(opts.lockfilePath, lock)
      }
    }
  }

  return {
    ok: true,
    packageName: pkgName,
    toolName,
    outputDir: opts.outputDir,
    copiedScripts,
    extractedFlags: [...discoveredFlags],
    masked,
  }
}
