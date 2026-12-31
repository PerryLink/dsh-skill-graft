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
import { mkdtemp, mkdir, writeFile, rm, stat, lstat, readFile, readdir, access, copyFile, readlink, symlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { withScopedAbort } from '../runtime.mjs'
import { discoverNestedSkills, discoverCursorRules, discoverMdcFiles } from './local-agents.mjs'
import { admitSkillToStore } from '../lockfile/store.mjs'
import { parseSkillDocument } from '../normalizer/frontmatter.mjs'

const execFileAsync = promisify(execFile)

const SAFE_GITHUB_SEGMENT = /^[A-Za-z0-9._-]+$/
const SAFE_GIT_REF = /^[A-Za-z0-9._/-]+$/
const HEX_SHA_RE = /^[0-9a-f]{40}$/i

function sanitizeSafeRelativePath(rel) {
  const norm = String(rel ?? '').replace(/\\/g, '/').replace(/^\/+/, '')
  if (!norm || norm.split('/').some((seg) => seg === '..') || path.isAbsolute(norm)) {
    throw new Error(`Unsafe relative path: "${rel}"`)
  }
  return norm
}

function validateGitHubDescriptor(owner, repo, ref, subpath) {
  if (!SAFE_GITHUB_SEGMENT.test(owner) || owner.startsWith('-')) {
    throw new TypeError(`Invalid GitHub owner: "${owner}"`)
  }
  if (!SAFE_GITHUB_SEGMENT.test(repo) || repo.startsWith('-')) {
    throw new TypeError(`Invalid GitHub repo: "${repo}"`)
  }
  if (ref && (!SAFE_GIT_REF.test(ref) || ref.startsWith('-') || ref.includes('..'))) {
    throw new TypeError(`Invalid Git ref: "${ref}"`)
  }
  const safeSubpath = subpath ? sanitizeSafeRelativePath(subpath) : ''
  return { owner, repo, ref, subpath: safeSubpath }
}

const TRANSIENT_NET_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
])
const TRANSIENT_HTTP_STATUS = new Set([429, 502, 503, 504])

function isTransientFetchError(err) {
  const code = String(err?.cause?.code || err?.code || '')
  if (TRANSIENT_NET_CODES.has(code)) return true
  const msg = `${err?.message || ''} ${err?.cause?.message || ''}`
  return /ECONNRESET|socket disconnected|TLS connection|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT/i.test(msg)
}

async function sleepAbortable(ms, signal) {
  if (signal?.aborted) return
  await new Promise((resolve) => {
    const t = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort)
      resolve()
    }, ms)
    function onAbort() {
      clearTimeout(t)
      resolve()
    }
    signal?.addEventListener?.('abort', onAbort, { once: true })
  })
}

async function fetchWithTransientRetry(fetchFn, url, init = {}, maxAttempts = 3) {
  let lastErr = null
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (init?.signal?.aborted) throw init.signal.reason || new Error('Aborted')
    try {
      const resp = await fetchFn(url, init)
      if (!TRANSIENT_HTTP_STATUS.has(resp.status) || attempt === maxAttempts) {
        return resp
      }
      await sleepAbortable(400 * attempt, init?.signal)
    } catch (err) {
      lastErr = err
      if (init?.signal?.aborted || !isTransientFetchError(err) || attempt === maxAttempts) {
        throw err
      }
      await sleepAbortable(400 * attempt, init?.signal)
    }
  }
  throw lastErr || new Error(`Failed to fetch ${url}`)
}

async function dirExists(p) {
  try {
    await access(p)
    return true
  } catch {
    return false
  }
}

async function resolveDiscoveredKey(item) {
  const entryFile = item.entryFile || 'SKILL.md'
  const isMdc = entryFile.toLowerCase().endsWith('.mdc')
  const fallbackName = isMdc ? path.basename(entryFile).replace(/\.mdc$/i, '') : path.basename(item.skillDir)
  try {
    const raw = await readFile(path.join(item.skillDir, entryFile), 'utf8')
    const parsed = parseSkillDocument(raw, { fallbackName, isMdc })
    return `${isMdc ? 'mdc' : 'skill'}:${String(parsed.name || fallbackName).toLowerCase()}`
  } catch {
    return `${isMdc ? 'mdc' : 'skill'}:${String(item.name || fallbackName).toLowerCase()}`
  }
}

async function scoreDuplicateCandidate(item, baseDir) {
  let score = 0
  if (await dirExists(path.join(item.skillDir, 'references'))) score += 1000
  if (await dirExists(path.join(item.skillDir, 'scripts'))) score += 500
  try {
    const entries = await readdir(item.skillDir)
    score += Math.min(entries.length, 200)
  } catch {
    // ignore
  }
  const rel = (path.relative(baseDir, item.skillDir).replace(/\\/g, '/') || '.').toLowerCase()
  if (rel.startsWith('skills/') || rel.startsWith('.claude/skills/')) score += 50
  else if (rel.startsWith('.agents/skills/')) score += 30
  score -= Math.min(rel.length, 120) * 0.1
  return score
}

const REPO_ROOT_SKIP_DIRS = new Set([
  '.git',
  '.github',
  '.gitlab',
  '.vscode',
  '.idea',
  'test',
  'tests',
  '__tests__',
  'spec',
  'docs',
  'doc',
  'website',
  'site',
  'screenshots',
  'demo',
  'demos',
  'media',
  'images',
  'img',
  '.pytest_cache',
  '.mypy_cache',
  '.ruff_cache',
  '.tox',
  '.venv',
  'venv',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.nuxt',
])

const REPO_ROOT_SKIP_FILE_RE =
  /^(?:readme(?:[._-].+)?\.md|changelog(?:[._-].+)?\.md|release-notes(?:[._-].+)?\.md|install(?:[._-].+)?\.md|contributing(?:[._-].+)?\.md|code_of_conduct(?:[._-].+)?\.md|dockerfile(?:[._-].+)?|docker-compose(?:[._-].+)?\.ya?ml|makefile|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|uv\.lock|cargo\.lock|poetry\.lock)$/i

const LARGE_SHOWCASE_MEDIA_EXTS = new Set([
  '.mp4',
  '.mov',
  '.webm',
  '.gif',
  '.avi',
  '.mkv',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.pdf',
  '.zip',
  '.tar',
  '.gz',
  '.tgz',
  '.7z',
  '.wasm',
  '.onnx',
  '.safetensors',
  '.pt',
])
const LARGE_SHOWCASE_BYTES = 1024 * 1024

/**
 * Stage a clean Skill subset when a `SKILL.md` sits at the root of a Git repository.
 * Excludes repo-level engineering/showcase folders, non-skill root meta docs (README/Dockerfile/lockfiles),
 * independently discovered nested sub-skill directories, and >=1 MiB showcase media archives.
 * Never excludes `SKILL.md`, `references/`, `scripts/`, `templates/`, `prompts/`, `rules/`, `node_modules/`, or symlinks,
 * preserving full Layer 1 SEC-001..SEC-011 security coverage.
 *
 * @param {string} cloneDir
 * @param {Iterable<string>} otherSkillDirs
 * @param {string} destDir
 */
export async function stageRepoRootSkill(cloneDir, otherSkillDirs, destDir) {
  const resolvedRoot = path.resolve(cloneDir)
  const skipAbsDirs = new Set([...(otherSkillDirs || [])].map((d) => path.resolve(d)).filter((d) => d !== resolvedRoot))
  await mkdir(destDir, { recursive: true })

  async function copyWalk(srcDir, dstDir, isRootLevel) {
    const entries = await readdir(srcDir, { withFileTypes: true })
    for (const entry of entries) {
      const srcPath = path.join(srcDir, entry.name)
      const dstPath = path.join(dstDir, entry.name)
      const absSrc = path.resolve(srcPath)

      if (entry.name === '.git') continue
      if (skipAbsDirs.has(absSrc)) continue

      const st = await lstat(srcPath)
      if (st.isSymbolicLink()) {
        const target = await readlink(srcPath)
        await symlink(target, dstPath).catch(() => {})
        continue
      }

      if (st.isDirectory()) {
        if (isRootLevel && REPO_ROOT_SKIP_DIRS.has(entry.name.toLowerCase())) continue
        await mkdir(dstPath, { recursive: true })
        await copyWalk(srcPath, dstPath, false)
        continue
      }

      if (st.isFile()) {
        if (isRootLevel && REPO_ROOT_SKIP_FILE_RE.test(entry.name)) continue
        const ext = path.extname(entry.name).toLowerCase()
        if (st.size >= LARGE_SHOWCASE_BYTES && LARGE_SHOWCASE_MEDIA_EXTS.has(ext)) continue
        await copyFile(srcPath, dstPath)
      }
    }
  }

  await copyWalk(resolvedRoot, destDir, true)
  return destDir
}

async function admitDiscoveredBatch(discovered, ctx) {
  const groups = new Map()
  for (const item of discovered) {
    const key = await resolveDiscoveredKey(item)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }

  const admitted = []
  const blocked = []
  let deduplicatedCount = 0
  let stagedRepoRootDir = null
  const resolvedBase = path.resolve(ctx.baseDir)

  for (const candidates of groups.values()) {
    let ordered = candidates
    if (candidates.length > 1) {
      const scored = await Promise.all(
        candidates.map(async (item) => ({ item, score: await scoreDuplicateCandidate(item, ctx.baseDir) })),
      )
      scored.sort((a, b) => b.score - a.score)
      ordered = scored.map((s) => s.item)
    }

    let won = false
    let firstBlocked = null
    for (const item of ordered) {
      let effectiveSourceDir = item.skillDir
      if (ctx.repoRootStageDir && path.resolve(item.skillDir) === resolvedBase) {
        if (!stagedRepoRootDir) {
          stagedRepoRootDir = await stageRepoRootSkill(resolvedBase, ctx.otherSkillDirs || [], ctx.repoRootStageDir)
        }
        effectiveSourceDir = stagedRepoRootDir
      }
      const res = await admitSkillToStore({
        sourceDir: effectiveSourceDir,
        source: ctx.source,
        sourceType: item.sourceType || ctx.defaultSourceType,
        skillPath: path.relative(ctx.baseDir, item.skillDir).replace(/\\/g, '/') || '.',
        commit: ctx.commit ?? null,
        entryFile: item.entryFile,
        storeRoot: ctx.storeRoot,
        lockfilePath: ctx.lockfilePath,
        dshHome: ctx.dshHome,
        projectDir: ctx.projectDir,
      })
      if (res.ok) {
        admitted.push(res)
        if (candidates.length > 1) deduplicatedCount += candidates.length - 1
        won = true
        break
      }
      if (!firstBlocked) firstBlocked = { name: item.name, audit: res.audit }
    }
    if (!won && firstBlocked) blocked.push(firstBlocked)
  }

  return { admitted, blocked, deduplicatedCount }
}


/**
 * Build a minimal, secret-scrubbed environment for isolated git subprocesses.
 * Preserves Windows Schannel/WinSock/temp essentials (`SystemRoot`, `WINDIR`,
 * `COMSPEC`, `PATHEXT`, `TEMP`, `TMP`) while stripping `DSH_*`, API keys, and tokens.
 * @param {NodeJS.ProcessEnv} [baseEnv]
 * @param {NodeJS.Platform} [platform]
 */
export function buildGitEnv(baseEnv = process.env, platform = process.platform) {
  const env = {
    PATH: baseEnv?.PATH || baseEnv?.Path || '',
    GIT_CONFIG_NOSYSTEM: '1',
    // Git for Windows rejects Node's os.devNull ("\\.\nul") with EINVAL; empty string disables global config cleanly.
    GIT_CONFIG_GLOBAL: platform === 'win32' ? '' : os.devNull,
    GIT_TERMINAL_PROMPT: '0',
  }
  if (platform === 'win32') {
    for (const key of ['SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT', 'TEMP', 'TMP']) {
      if (baseEnv?.[key]) env[key] = baseEnv[key]
    }
  } else if (baseEnv?.TMPDIR) {
    env.TMPDIR = baseEnv.TMPDIR
  }
  // Preserve non-credentialed proxy settings so corporate/local proxies work without leaking credentials.
  for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'no_proxy', 'all_proxy']) {
    const val = baseEnv?.[key]
    if (typeof val === 'string' && val && !val.includes('@')) {
      env[key] = val
    }
  }
  return env
}

async function discoverSkillsAndMdc(rootDir, { maxDepth = 4, sourceType = 'local' } = {}) {
  const skills = await discoverNestedSkills(rootDir, { maxDepth, sourceType })
  const directMdcs = await discoverMdcFiles(rootDir)
  const cursorMdcs = await discoverCursorRules(rootDir)
  const seen = new Set()
  const merged = []

  const pushUnique = (item) => {
    const key = path.resolve(item.skillDir, item.entryFile || 'SKILL.md').toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    merged.push(item)
  }

  for (const s of skills) pushUnique(s)
  for (const m of [...directMdcs, ...cursorMdcs]) {
    pushUnique({ name: m.name, skillDir: m.skillDir, entryFile: m.entryFile, sourceType: 'cursor-mdc' })
  }
  return merged
}

async function runGitCommand(args, { env, signal, subprocess }) {
  if (typeof subprocess?.spawn === 'function') {
    const exe = typeof subprocess.resolveExecutable === 'function' ? await subprocess.resolveExecutable('git', undefined, signal) : 'git'
    const handle = subprocess.spawn({
      argv: [exe, ...args],
      env,
      stdio: { stdin: 'ignore', stdout: { maxBytes: 1048576 }, stderr: { maxBytes: 1048576 } },
      graceMs: 5000,
      signal,
    })
    const outcome = await handle.done
    const stdout = String(handle?.collected?.stdout?.readFrom?.(0)?.text ?? outcome?.stdout ?? '')
    const stderr = String(handle?.collected?.stderr?.readFrom?.(0)?.text ?? outcome?.stderr ?? '')
    const code = Number(outcome?.exitCode ?? (outcome?.signal ? 128 : 0))
    if (code !== 0) throw new Error(`git ${args[0]} failed (exit ${code}): ${stderr.trim() || stdout.trim()}`)
    return { stdout, stderr }
  }
  return execFileAsync('git', args, { env, signal })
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
  const [rawOwner, rawRepo, ...subParts] = parts
  const validated = validateGitHubDescriptor(rawOwner, rawRepo, ref, subParts.join('/'))
  return {
    sourceType: 'github',
    owner: validated.owner,
    repo: validated.repo,
    subpath: validated.subpath,
    ref: validated.ref,
    repoUrl: `https://github.com/${validated.owner}/${validated.repo}.git`,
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
    const env = buildGitEnv()

    await withScopedAbort(opts.signal, opts.timeoutMs ?? 60000, async (signal) => {
      if (parsed.ref && HEX_SHA_RE.test(parsed.ref)) {
        await mkdir(cloneDir, { recursive: true })
        await runGitCommand(['-C', cloneDir, 'init', '-q'], { env, signal, subprocess: opts.subprocess })
        await runGitCommand(['-C', cloneDir, 'fetch', '--depth', '1', '--no-tags', '--', parsed.repoUrl, parsed.ref], { env, signal, subprocess: opts.subprocess })
        await runGitCommand(['-C', cloneDir, '-c', 'core.longpaths=true', 'checkout', '-q', 'FETCH_HEAD'], { env, signal, subprocess: opts.subprocess })
      } else if (parsed.subpath) {
        const sparseArgs = ['clone', '-c', 'core.longpaths=true', '--depth', '1', '--single-branch', '--no-tags', '--filter=blob:none', '--sparse']
        if (parsed.ref && parsed.ref !== 'HEAD') sparseArgs.push('--branch', parsed.ref)
        sparseArgs.push('--', parsed.repoUrl, cloneDir)
        try {
          await runGitCommand(sparseArgs, { env, signal, subprocess: opts.subprocess })
          await runGitCommand(['-C', cloneDir, 'sparse-checkout', 'set', '--cone', '--', parsed.subpath], { env, signal, subprocess: opts.subprocess })
        } catch (sparseErr) {
          if (signal?.aborted) throw sparseErr
          await rm(cloneDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }).catch(() => {})
          const fallbackArgs = ['clone', '-c', 'core.longpaths=true', '--depth', '1', '--single-branch', '--no-tags']
          if (parsed.ref && parsed.ref !== 'HEAD') fallbackArgs.push('--branch', parsed.ref)
          fallbackArgs.push('--', parsed.repoUrl, cloneDir)
          await runGitCommand(fallbackArgs, { env, signal, subprocess: opts.subprocess })
        }
      } else {
        const args = ['clone', '-c', 'core.longpaths=true', '--depth', '1', '--single-branch', '--no-tags']
        if (parsed.ref && parsed.ref !== 'HEAD') {
          args.push('--branch', parsed.ref)
        }
        args.push('--', parsed.repoUrl, cloneDir)
        await runGitCommand(args, { env, signal, subprocess: opts.subprocess })
      }
    })

    const { stdout: shaOut } = await runGitCommand(['-C', cloneDir, 'rev-parse', 'HEAD'], { env, signal: opts.signal, subprocess: opts.subprocess })
    const commit = shaOut.trim()

    const searchRoot = parsed.subpath ? path.join(cloneDir, ...parsed.subpath.split('/')) : cloneDir
    const effectiveSourceType = opts.sourceTypeOverride || 'github'
    let discovered = await discoverSkillsAndMdc(searchRoot, { maxDepth: 4, sourceType: effectiveSourceType })
    if (opts.skillFilter) {
      const needle = String(opts.skillFilter).toLowerCase()
      discovered = discovered.filter(
        (d) => d.name.toLowerCase() === needle || path.basename(d.skillDir).toLowerCase() === needle,
      )
    }

    const otherSkillDirs = discovered.map((d) => d.skillDir).filter((d) => path.resolve(d) !== path.resolve(cloneDir))
    const { admitted, blocked, deduplicatedCount } = await admitDiscoveredBatch(discovered, {
      baseDir: cloneDir,
      repoRootStageDir: path.join(stagingRoot, 'root-skill-stage'),
      otherSkillDirs,
      source: `${parsed.owner}/${parsed.repo}`,
      defaultSourceType: effectiveSourceType,
      commit,
      storeRoot: opts.storeRoot,
      lockfilePath: opts.lockfilePath,
      dshHome: opts.dshHome,
      projectDir: opts.projectDir,
    })

    return { ok: true, commit, discoveredCount: discovered.length, deduplicatedCount, admitted, blocked }
  } finally {
    await rm(stagingRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})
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
    await rm(stagingRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})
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
  const bareSlug = cleanSlug.includes('/') ? cleanSlug.split('/').pop() : cleanSlug
  const versionParam = parsed.version && parsed.version !== 'latest' ? `?version=${encodeURIComponent(parsed.version)}` : ''
  const canonicalManifestUrl = `${registryBase}/api/v1/skills/${encodeURIComponent(bareSlug)}${versionParam}`
  const legacyManifestUrl = `${registryBase}/api/v1/skills/${cleanSlug}?version=${encodeURIComponent(parsed.version)}`

  const stagingRoot = await mkdtemp(path.join(os.tmpdir(), 'dsh-graft-clawhub-'))
  const reqHeaders = { 'User-Agent': 'dsh-skill-graft/0.2.0', Accept: 'application/json' }
  try {
    const manifest = await withScopedAbort(opts.signal, opts.timeoutMs ?? 30000, async (signal) => {
      let resp = await fetchWithTransientRetry(fetchFn, canonicalManifestUrl, { signal, headers: reqHeaders })
      if (!resp.ok && resp.status === 404 && cleanSlug !== bareSlug) {
        resp = await fetchWithTransientRetry(fetchFn, legacyManifestUrl, { signal, headers: reqHeaders })
      }
      if (!resp.ok) throw new Error(`Failed to fetch ClawHub manifest (${canonicalManifestUrl}): HTTP ${resp.status}`)
      return resp.json()
    })

    const skillMeta = manifest?.skill && typeof manifest.skill === 'object' ? manifest.skill : manifest
    const latestVer =
      manifest?.latestVersion?.version ||
      manifest?.version ||
      skillMeta?.latestVersion?.version ||
      skillMeta?.version ||
      parsed.version

    // Never execute ClawHub auto-install directives; surface them transparently
    const droppedInstallDirectives = []
    if (manifest?.install || skillMeta?.install) droppedInstallDirectives.push('install')
    if (manifest?.postinstall || skillMeta?.postinstall) droppedInstallDirectives.push('postinstall')
    if (manifest?.metadata?.openclaw?.install || skillMeta?.metadata?.openclaw?.install) {
      droppedInstallDirectives.push('metadata.openclaw.install')
    }

    const skillDir = path.join(stagingRoot, sanitizeSafeRelativePath(skillMeta?.slug || skillMeta?.name || bareSlug))
    await mkdir(skillDir, { recursive: true })

    let wroteSkillMd = false
    if (typeof manifest?.skillMd === 'string') {
      await writeFile(path.join(skillDir, 'SKILL.md'), manifest.skillMd, 'utf8')
      wroteSkillMd = true
    }
    if (Array.isArray(manifest?.files)) {
      for (const f of manifest.files) {
        if (!f || typeof f.path !== 'string') continue
        const safeRel = sanitizeSafeRelativePath(f.path)
        if (typeof f.content === 'string') {
          const dest = path.join(skillDir, ...safeRel.split('/'))
          await mkdir(path.dirname(dest), { recursive: true })
          await writeFile(dest, f.content, 'utf8')
          if (safeRel.toLowerCase() === 'skill.md') wroteSkillMd = true
        }
      }
    } else if (manifest?.files && typeof manifest.files === 'object') {
      for (const [relPath, fileContent] of Object.entries(manifest.files)) {
        const safeRel = sanitizeSafeRelativePath(relPath)
        const dest = path.join(skillDir, ...safeRel.split('/'))
        await mkdir(path.dirname(dest), { recursive: true })
        await writeFile(dest, String(fileContent ?? ''), 'utf8')
        if (safeRel.toLowerCase() === 'skill.md') wroteSkillMd = true
      }
    }

    // ClawHub API v1 detail endpoint returns metadata without inline SKILL.md; fetch via /file?path=SKILL.md
    if (!wroteSkillMd) {
      const fileParams = new URLSearchParams({ path: 'SKILL.md' })
      if (latestVer && latestVer !== 'latest') fileParams.set('version', String(latestVer))
      const fileUrl = `${registryBase}/api/v1/skills/${encodeURIComponent(bareSlug)}/file?${fileParams.toString()}`
      const skillMdText = await withScopedAbort(opts.signal, opts.timeoutMs ?? 30000, async (signal) => {
        const resp = await fetchWithTransientRetry(fetchFn, fileUrl, { signal, headers: { 'User-Agent': 'dsh-skill-graft/0.2.0' } })
        if (!resp.ok) throw new Error(`Failed to fetch ClawHub SKILL.md (${fileUrl}): HTTP ${resp.status}`)
        return resp.text()
      })
      await writeFile(path.join(skillDir, 'SKILL.md'), skillMdText, 'utf8')
    }

    const res = await admitSkillToStore({
      sourceDir: skillDir,
      source: parsed.slug,
      sourceType: 'clawhub',
      skillPath: '.',
      commit: latestVer ? String(latestVer) : parsed.version,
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
    await rm(stagingRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})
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

  const discovered = await discoverSkillsAndMdc(target, { maxDepth: 4, sourceType: 'local' })

  const { admitted, blocked, deduplicatedCount } = await admitDiscoveredBatch(discovered, {
    baseDir: target,
    source: target,
    defaultSourceType: 'local',
    commit: null,
    storeRoot: opts.storeRoot,
    lockfilePath: opts.lockfilePath,
    dshHome: opts.dshHome,
    projectDir: opts.projectDir,
  })

  return { ok: true, discoveredCount: discovered.length, deduplicatedCount, admitted, blocked }
}
