/**
 * @module dsh-skill-graft/importers/remote
 * Remote source descriptor parser & fetchers for:
 * - GitHub repos (`owner/repo[/path][@ref]`) via isolated shallow clone
 * - skills.sh (`skills.sh:owner/repo[@skill]`) & `/.well-known/skills/` HTTP discovery
 * - ClawHub (`clawhub:@handle/slug[@version]`) with install-directive stripping & mandatory quarantine
 * - Local directories (`local:/path`)
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, writeFile, rm, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { withScopedAbort } from '../runtime.mjs'
import { discoverNestedSkills, discoverCursorRules } from './local-agents.mjs'
import { admitSkillToStore } from '../lockfile/store.mjs'

const execFileAsync = promisify(execFile)

function sanitizeSafeRelativePath(rel) {
  const norm = String(rel ?? '').replace(/\\/g, '/').replace(/^\/+/, '')
  if (!norm || norm.includes('..') || path.isAbsolute(norm)) {
    throw new Error(`Unsafe remote relative path: "${rel}"`)
  }
  return norm
}

/**
 * Parse a user-supplied source specifier into a canonical remote descriptor.
 * Supported forms:
 * - `github:owner/repo[/subpath][@ref]` or `owner/repo[/subpath][@ref]`
 * - `clawhub:@handle/slug[@version]`
 * - `skills.sh:owner/repo[@skill]` or `https://host/.well-known/skills/...`
 * - `local:/abs/or/rel/path`
 *
 * @param {string} rawSpec
 */
export function parseSourceSpecifier(rawSpec) {
  const spec = String(rawSpec ?? '').trim()
  if (!spec) throw new TypeError('Source specifier cannot be empty')

  if (/^https?:\/\/[^/]+\/\.well-known\/skills(?:\/.*)?$/i.test(spec)) {
    return { sourceType: 'skills-sh', wellKnownUrl: spec.replace(/\/+$/, ''), raw: spec }
  }

  if (spec.startsWith('clawhub:')) {
    const rest = spec.slice('clawhub:'.length)
    const [slug, version = 'latest'] = rest.split(/@(?=[^/]+$)/)
    return { sourceType: 'clawhub', slug, version, raw: spec }
  }

  if (spec.startsWith('skills.sh:')) {
    const rest = spec.slice('skills.sh:'.length)
    const [repoPart, skillFilter = null] = rest.split('@')
    return { sourceType: 'skills-sh', repo: repoPart, skillFilter, raw: spec }
  }

  if (spec.startsWith('local:') || path.isAbsolute(spec) || spec.startsWith('./') || spec.startsWith('../')) {
    const localPath = spec.startsWith('local:') ? spec.slice('local:'.length) : spec
    return { sourceType: 'local', localPath: path.resolve(localPath), raw: spec }
  }

  const stripped = spec.replace(/^github:/, '')
  const [pathPart, ref = 'HEAD'] = stripped.split('@')
  const parts = pathPart.split('/').filter(Boolean)
  if (parts.length < 2) {
    throw new TypeError(`Invalid GitHub specifier "${spec}": expected owner/repo[/subpath][@ref]`)
  }
  const [owner, repo, ...subParts] = parts
  return {
    sourceType: 'github',
    owner,
    repo,
    subpath: subParts.join('/'),
    ref,
    repoUrl: `https://github.com/${owner}/${repo}.git`,
    raw: spec,
  }
}

/**
 * Clone a GitHub repo shallowly into a temporary staging dir without reading user git config,
 * resolve the exact 40-char commit SHA, audit every discovered skill, and admit safe ones.
 *
 * @param {string} rawSpec
 * @param {{ storeRoot?: string, lockfilePath?: string, dshHome?: string, projectDir?: string, signal?: AbortSignal, timeoutMs?: number, skillFilter?: string | null, sourceTypeOverride?: string }} [opts]
 */
export async function importFromGitHub(rawSpec, opts = {}) {
  const parsed = parseSourceSpecifier(rawSpec)
  if (parsed.sourceType !== 'github') {
    throw new TypeError(`Expected github source, got ${parsed.sourceType}`)
  }

  const stagingRoot = await mkdtemp(path.join(os.tmpdir(), 'dsh-graft-stage-'))
  const cloneDir = path.join(stagingRoot, 'repo')

  try {
    const env = {
      PATH: process.env.PATH || '',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: os.devNull,
      GIT_TERMINAL_PROMPT: '0',
    }

    await withScopedAbort(opts.signal, opts.timeoutMs ?? 60000, async (signal) => {
      const args = ['clone', '--depth', '1']
      if (parsed.ref && parsed.ref !== 'HEAD') {
        args.push('--branch', parsed.ref)
      }
      args.push(parsed.repoUrl, cloneDir)
      await execFileAsync('git', args, { env, signal })
    })

    const { stdout: shaOut } = await execFileAsync('git', ['-C', cloneDir, 'rev-parse', 'HEAD'], { env })
    const commit = shaOut.trim()

    const searchRoot = parsed.subpath ? path.join(cloneDir, parsed.subpath) : cloneDir
    const effectiveSourceType = opts.sourceTypeOverride || 'github'
    let discovered = await discoverNestedSkills(searchRoot, { maxDepth: 4, sourceType: effectiveSourceType })
    if (opts.skillFilter) {
      const needle = String(opts.skillFilter).toLowerCase()
      discovered = discovered.filter(
        (d) => d.name.toLowerCase() === needle || path.basename(d.skillDir).toLowerCase() === needle,
      )
    }

    const admitted = []
    const blocked = []

    for (const item of discovered) {
      const res = await admitSkillToStore({
        sourceDir: item.skillDir,
        source: `${parsed.owner}/${parsed.repo}`,
        sourceType: effectiveSourceType,
        skillPath: path.relative(cloneDir, item.skillDir).replace(/\\/g, '/') || '.',
        commit,
        entryFile: item.entryFile,
        storeRoot: opts.storeRoot,
        lockfilePath: opts.lockfilePath,
        dshHome: opts.dshHome,
        projectDir: opts.projectDir,
      })
      if (res.ok) admitted.push(res)
      else blocked.push({ name: item.name, audit: res.audit })
    }

    return { ok: true, commit, discoveredCount: discovered.length, admitted, blocked }
  } finally {
    await rm(stagingRoot, { recursive: true, force: true })
  }
}

/**
 * Import skills from `skills.sh:owner/repo[@skill]` or an HTTP `/.well-known/skills/` endpoint.
 * Stages downloaded files into a temporary directory and runs Layer 1 security audit before admission.
 *
 * @param {string} rawSpec
 * @param {{ fetchImpl?: typeof fetch, storeRoot?: string, lockfilePath?: string, dshHome?: string, projectDir?: string, signal?: AbortSignal, timeoutMs?: number }} [opts]
 */
export async function importFromSkillsSh(rawSpec, opts = {}) {
  const parsed = parseSourceSpecifier(rawSpec)
  if (parsed.sourceType !== 'skills-sh') {
    throw new TypeError(`Expected skills-sh source, got ${parsed.sourceType}`)
  }

  // Repository shorthand delegates to isolated GitHub clone with skills-sh provenance
  if (parsed.repo && !parsed.wellKnownUrl) {
    return importFromGitHub(`github:${parsed.repo}`, {
      ...opts,
      skillFilter: parsed.skillFilter,
      sourceTypeOverride: 'skills-sh',
    })
  }

  const fetchFn = opts.fetchImpl ?? globalThis.fetch
  if (typeof fetchFn !== 'function') {
    throw new Error('HTTP fetch is unavailable in this runtime')
  }

  const stagingRoot = await mkdtemp(path.join(os.tmpdir(), 'dsh-graft-wellknown-'))
  try {
    const baseUrl = parsed.wellKnownUrl
    const indexUrl = baseUrl.endsWith('/index.json') ? baseUrl : `${baseUrl}/index.json`

    const indexJson = await withScopedAbort(opts.signal, opts.timeoutMs ?? 30000, async (signal) => {
      const resp = await fetchFn(indexUrl, { signal })
      if (!resp.ok) throw new Error(`Failed to fetch ${indexUrl}: HTTP ${resp.status}`)
      return resp.json()
    })

    const skillsList = Array.isArray(indexJson?.skills) ? indexJson.skills : []
    const admitted = []
    const blocked = []

    for (const item of skillsList) {
      const skillName = String(item?.name ?? '').trim()
      if (!skillName) continue
      const skillStage = path.join(stagingRoot, sanitizeSafeRelativePath(skillName))
      await mkdir(skillStage, { recursive: true })

      const files = Array.isArray(item.files) && item.files.length > 0 ? item.files : ['SKILL.md']
      for (const relFile of files) {
        const safeRel = sanitizeSafeRelativePath(relFile)
        const fileUrl = `${baseUrl.replace(/\/index\.json$/, '')}/${encodeURIComponent(skillName)}/${safeRel}`
        const content = await withScopedAbort(opts.signal, opts.timeoutMs ?? 30000, async (signal) => {
          const resp = await fetchFn(fileUrl, { signal })
          if (!resp.ok) throw new Error(`Failed to fetch ${fileUrl}: HTTP ${resp.status}`)
          return resp.text()
        })
        const dest = path.join(skillStage, ...safeRel.split('/'))
        await mkdir(path.dirname(dest), { recursive: true })
        await writeFile(dest, content, 'utf8')
      }

      const res = await admitSkillToStore({
        sourceDir: skillStage,
        source: baseUrl,
        sourceType: 'skills-sh',
        skillPath: skillName,
        commit: item.version ? String(item.version) : null,
        storeRoot: opts.storeRoot,
        lockfilePath: opts.lockfilePath,
        dshHome: opts.dshHome,
        projectDir: opts.projectDir,
      })
      if (res.ok) admitted.push(res)
      else blocked.push({ name: skillName, audit: res.audit })
    }

    return { ok: true, discoveredCount: skillsList.length, admitted, blocked }
  } finally {
    await rm(stagingRoot, { recursive: true, force: true })
  }
}

/**
 * Import a skill from ClawHub (`clawhub:@handle/slug[@version]`).
 * Explicitly strips and reports any `install` / `postinstall` / `requires.bins` auto-install
 * directives without executing them, and forces admitted records into `quarantined`.
 *
 * @param {string} rawSpec
 * @param {{ fetchImpl?: typeof fetch, registryUrl?: string, storeRoot?: string, lockfilePath?: string, dshHome?: string, projectDir?: string, signal?: AbortSignal, timeoutMs?: number }} [opts]
 */
export async function importFromClawHub(rawSpec, opts = {}) {
  const parsed = parseSourceSpecifier(rawSpec)
  if (parsed.sourceType !== 'clawhub') {
    throw new TypeError(`Expected clawhub source, got ${parsed.sourceType}`)
  }

  const fetchFn = opts.fetchImpl ?? globalThis.fetch
  if (typeof fetchFn !== 'function') {
    throw new Error('HTTP fetch is unavailable in this runtime')
  }

  const registryBase = String(opts.registryUrl || 'https://clawhub.ai').replace(/\/+$/, '')
  const cleanSlug = parsed.slug.replace(/^@/, '')
  const manifestUrl = `${registryBase}/api/v1/skills/${cleanSlug}?version=${encodeURIComponent(parsed.version)}`

  const stagingRoot = await mkdtemp(path.join(os.tmpdir(), 'dsh-graft-clawhub-'))
  try {
    const manifest = await withScopedAbort(opts.signal, opts.timeoutMs ?? 30000, async (signal) => {
      const resp = await fetchFn(manifestUrl, { signal })
      if (!resp.ok) throw new Error(`Failed to fetch ClawHub manifest (${manifestUrl}): HTTP ${resp.status}`)
      return resp.json()
    })

    // Never execute ClawHub auto-install directives; surface them transparently
    const droppedInstallDirectives = []
    if (manifest?.install) droppedInstallDirectives.push('install')
    if (manifest?.postinstall) droppedInstallDirectives.push('postinstall')
    if (manifest?.metadata?.openclaw?.install) droppedInstallDirectives.push('metadata.openclaw.install')

    const skillDir = path.join(stagingRoot, sanitizeSafeRelativePath(manifest?.name || path.basename(cleanSlug)))
    await mkdir(skillDir, { recursive: true })

    if (typeof manifest?.skillMd === 'string') {
      await writeFile(path.join(skillDir, 'SKILL.md'), manifest.skillMd, 'utf8')
    }
    if (manifest?.files && typeof manifest.files === 'object') {
      for (const [relPath, fileContent] of Object.entries(manifest.files)) {
        const safeRel = sanitizeSafeRelativePath(relPath)
        const dest = path.join(skillDir, ...safeRel.split('/'))
        await mkdir(path.dirname(dest), { recursive: true })
        await writeFile(dest, String(fileContent ?? ''), 'utf8')
      }
    }

    const res = await admitSkillToStore({
      sourceDir: skillDir,
      source: parsed.slug,
      sourceType: 'clawhub',
      skillPath: '.',
      commit: manifest?.version ? String(manifest.version) : parsed.version,
      storeRoot: opts.storeRoot,
      lockfilePath: opts.lockfilePath,
      dshHome: opts.dshHome,
      projectDir: opts.projectDir,
    })

    if (!res.ok) {
      return { ok: false, code: res.code, discoveredCount: 1, admitted: [], blocked: [{ name: parsed.slug, audit: res.audit }], droppedInstallDirectives }
    }

    return {
      ok: true,
      discoveredCount: 1,
      admitted: [res],
      blocked: [],
      droppedInstallDirectives,
    }
  } finally {
    await rm(stagingRoot, { recursive: true, force: true })
  }
}

/**
 * Unified importer dispatching `local:`, `github:`, `skills.sh:`, `/.well-known/skills/`, and `clawhub:`.
 *
 * @param {string} rawSpec
 * @param {Record<string, any>} [opts]
 */
export async function importFromSource(rawSpec, opts = {}) {
  const parsed = parseSourceSpecifier(rawSpec)
  if (parsed.sourceType === 'github') return importFromGitHub(rawSpec, opts)
  if (parsed.sourceType === 'skills-sh') return importFromSkillsSh(rawSpec, opts)
  if (parsed.sourceType === 'clawhub') return importFromClawHub(rawSpec, opts)

  // local directory or file
  const target = parsed.localPath
  const st = await stat(target)
  if (!st.isDirectory()) {
    throw new Error(`Local source must be a directory: "${target}"`)
  }

  let discovered = await discoverNestedSkills(target, { maxDepth: 4, sourceType: 'local' })
  if (discovered.length === 0) {
    const mdcs = await discoverCursorRules(target)
    discovered = mdcs.map((m) => ({ name: m.name, skillDir: m.skillDir, entryFile: m.entryFile, sourceType: 'cursor-mdc' }))
  }

  const admitted = []
  const blocked = []
  for (const item of discovered) {
    const res = await admitSkillToStore({
      sourceDir: item.skillDir,
      source: target,
      sourceType: item.sourceType || 'local',
      skillPath: path.relative(target, item.skillDir).replace(/\\/g, '/') || '.',
      entryFile: item.entryFile,
      storeRoot: opts.storeRoot,
      lockfilePath: opts.lockfilePath,
      dshHome: opts.dshHome,
      projectDir: opts.projectDir,
    })
    if (res.ok) admitted.push(res)
    else blocked.push({ name: item.name, audit: res.audit })
  }

  return { ok: true, discoveredCount: discovered.length, admitted, blocked }
}
