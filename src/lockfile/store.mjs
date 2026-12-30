/**
 * @module dsh-skill-graft/lockfile/store
 * Content-addressed skill store (<dshHome>/skill-graft/store/<computedHash>/)
 * with 0o700 directory hygiene (defending against DSH 0.4.0-rc.2 0o644 default text mode),
 * audit gate before admission, lockfile auto-hydration, and atomic dsh-skills-lock.json persistence.
 */

import { mkdir, copyFile, rm, access, readFile, readdir, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { collectSkillFiles, computeSkillFolderHash, readLockfile, writeLockfile } from './hasher.mjs'
import { auditSkillDirectory } from '../security/rules.mjs'
import { parseSkillDocument, classifySkillArchetype } from '../normalizer/frontmatter.mjs'

export function resolveDefaultStoreRoot(dshHome) {
  const base = dshHome || process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(base, 'skill-graft', 'store')
}

export function resolveDefaultHomeLockfile(dshHome) {
  const base = dshHome || process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(base, 'skill-graft', 'dsh-skills-lock.json')
}

export function resolveDefaultLockfile(projectDir) {
  return path.join(projectDir || process.cwd(), 'dsh-skills-lock.json')
}

async function pathExists(p) {
  try {
    await access(p)
    return true
  } catch {
    return false
  }
}

/**
 * Audit, hash, and admit a local/staged skill directory into the content-addressed store,
 * then record provenance in dsh-skills-lock.json.
 *
 * @param {{
 *   sourceDir: string,
 *   source: string,
 *   sourceType: string,
 *   skillPath?: string,
 *   commit?: string | null,
 *   storeRoot?: string,
 *   lockfilePath?: string,
 *   dshHome?: string,
 *   projectDir?: string,
 *   entryFile?: string,
 * }} opts
 */
export async function admitSkillToStore(opts) {
  const audit = await auditSkillDirectory(opts.sourceDir, { sourceType: opts.sourceType })
  if (!audit.ok) {
    return {
      ok: false,
      code: 'SECURITY_BLOCKED',
      audit,
    }
  }

  const { computedHash, fileCount, totalBytes } = await computeSkillFolderHash(opts.sourceDir)
  const storeRoot = opts.storeRoot || resolveDefaultStoreRoot(opts.dshHome)
  const targetDir = path.join(storeRoot, computedHash)

  await mkdir(storeRoot, { recursive: true, mode: 0o700 })
  if (!(await pathExists(targetDir))) {
    await mkdir(targetDir, { recursive: true, mode: 0o700 })
    const { files } = await collectSkillFiles(opts.sourceDir)
    for (const f of files) {
      const dest = path.join(targetDir, ...f.relPath.split('/'))
      await mkdir(path.dirname(dest), { recursive: true, mode: 0o700 })
      await copyFile(f.absPath, dest)
    }
  }

  const entryFile = opts.entryFile || 'SKILL.md'
  const entryAbs = path.join(targetDir, entryFile)
  const rawMd = (await pathExists(entryAbs)) ? await readFile(entryAbs, 'utf8') : ''
  const isMdc = entryFile.toLowerCase().endsWith('.mdc')
  const fallbackName = isMdc ? path.basename(entryFile).replace(/\.mdc$/i, '') : path.basename(opts.sourceDir)
  const parsed = parseSkillDocument(rawMd, {
    fallbackName,
    isMdc,
  })

  const { files: storedFiles } = await collectSkillFiles(targetDir)
  const hasScripts = storedFiles.some((f) => f.relPath.startsWith('scripts/'))
  const hasMcp = storedFiles.some((f) => f.relPath === '.mcp.json' || f.relPath.endsWith('/.mcp.json'))
  const archetype = classifySkillArchetype(parsed, { hasScripts, hasMcp })

  const credentialRefs = [
    ...new Set([...parsed.body.matchAll(/\$\{user_config\.([A-Za-z0-9_.-]+)\}/g)].map((m) => m[1])),
  ]

  const record = {
    source: opts.source,
    sourceType: opts.sourceType,
    skillPath: opts.skillPath || '.',
    commit: opts.commit ?? null,
    computedHash,
    entryFile,
    skillDir: targetDir,
    archetype,
    trustTier: audit.recommendedTier,
    securityGrade: audit.securityGrade,
    hasScripts,
    hasMcp,
    fileCount,
    totalBytes,
    approvedScripts: {},
    credentialRefs,
    droppedFields: parsed.droppedFields,
    graduatedBundle: null,
  }

  if (opts.lockfilePath || opts.projectDir) {
    const lockPath = opts.lockfilePath || resolveDefaultLockfile(opts.projectDir)
    const lock = await readLockfile(lockPath)
    lock.skills[parsed.name] = record
    await writeLockfile(lockPath, lock)
  }

  return {
    ok: true,
    name: parsed.name,
    record,
    audit,
  }
}

/**
 * Hydrate runtime GraftSkillEntry records from an existing `dsh-skills-lock.json`.
 * Skips entries whose `skillDir` is missing on disk.
 *
 * @param {string} lockfilePath
 * @returns {Promise<Array<Record<string, any>>>}
 */
export async function loadEntriesFromLockfile(lockfilePath) {
  const lock = await readLockfile(lockfilePath)
  const hydrated = []
  for (const [name, rec] of Object.entries(lock.skills ?? {})) {
    if (!rec || typeof rec !== 'object' || !rec.skillDir) continue
    hydrated.push({
      name,
      source: rec.source ?? '',
      sourceType: rec.sourceType ?? 'local',
      skillDir: rec.skillDir,
      entryFile: rec.entryFile || 'SKILL.md',
      trustTier: rec.trustTier || 'quarantined',
      archetype: rec.archetype,
      hasScripts: Boolean(rec.hasScripts),
      hasMcp: Boolean(rec.hasMcp),
      approvedScripts: rec.approvedScripts && typeof rec.approvedScripts === 'object' ? { ...rec.approvedScripts } : {},
      credentialRefs: Array.isArray(rec.credentialRefs) ? [...rec.credentialRefs] : [],
      graduatedBundle: rec.graduatedBundle ?? null,
    })
  }
  return hydrated
}

/**
 * Persist a partial update (e.g., `trustTier`, `approvedScripts`, `graduatedBundle`)
 * for an existing skill in `dsh-skills-lock.json`.
 *
 * @param {string} lockfilePath
 * @param {string} skillName
 * @param {Record<string, any>} patch
 */
export async function updateLockfileEntry(lockfilePath, skillName, patch) {
  const lock = await readLockfile(lockfilePath)
  const existing = lock.skills?.[skillName]
  if (!existing) return { ok: false, code: 'NOT_FOUND' }
  lock.skills[skillName] = { ...existing, ...patch }
  await writeLockfile(lockfilePath, lock)
  return { ok: true, name: skillName, record: lock.skills[skillName] }
}

export async function removeSkillFromLock(skillName, lockfilePath, options = {}) {
  const lock = await readLockfile(lockfilePath)
  const existing = lock.skills[skillName]
  if (!existing) return { ok: false, code: 'NOT_FOUND' }
  delete lock.skills[skillName]
  await writeLockfile(lockfilePath, lock)

  if (options.purgeStore && existing.skillDir) {
    const stillReferenced = Object.values(lock.skills).some((s) => s.computedHash === existing.computedHash)
    if (!stillReferenced) {
      await rm(existing.skillDir, { recursive: true, force: true })
    }
  }
  return { ok: true, removed: skillName, computedHash: existing.computedHash }
}

const SHA256_DIR_RE = /^[0-9a-f]{64}$/i

async function computeDirBytes(dir) {
  let total = 0
  let items
  try {
    items = await readdir(dir, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const item of items) {
    const full = path.join(dir, item.name)
    if (item.isDirectory()) {
      total += await computeDirBytes(full)
    } else if (item.isFile()) {
      try {
        const st = await stat(full)
        total += st.size
      } catch {
        // Ignore transient stat failures
      }
    }
  }
  return total
}

/**
 * Garbage-collect unreferenced 64-char SHA-256 snapshot directories under `storeRoot`.
 * Preserves every hash referenced by `lockfilePath` OR in-memory `activeEntries`,
 * and ignores any non-hash directory so user files are never touched.
 *
 * @param {{
 *   storeRoot?: string,
 *   lockfilePath?: string | null | false,
 *   dshHome?: string,
 *   activeEntries?: Array<Record<string, any>>,
 *   dryRun?: boolean,
 * }} [options]
 */
export async function gcOrphanStoreDirs(options = {}) {
  const storeRoot = options.storeRoot || resolveDefaultStoreRoot(options.dshHome)
  const dryRun = Boolean(options.dryRun)
  if (!(await pathExists(storeRoot))) {
    return { ok: true, dryRun, storeRoot, keptCount: 0, removedCount: 0, removedHashes: [], freedBytes: 0 }
  }

  const referenced = new Set()
  const trackSkillDir = (skillDir, hash) => {
    if (typeof hash === 'string' && SHA256_DIR_RE.test(hash)) referenced.add(hash.toLowerCase())
    if (typeof skillDir === 'string' && skillDir) {
      const rel = path.relative(storeRoot, skillDir)
      const top = rel.split(/[\\/]/)[0]
      if (top && SHA256_DIR_RE.test(top)) referenced.add(top.toLowerCase())
    }
  }

  if (options.lockfilePath) {
    const lock = await readLockfile(options.lockfilePath)
    for (const rec of Object.values(lock.skills ?? {})) {
      if (rec && typeof rec === 'object') trackSkillDir(rec.skillDir, rec.computedHash)
    }
  }
  for (const entry of options.activeEntries ?? []) {
    if (entry && typeof entry === 'object') trackSkillDir(entry.skillDir, entry.computedHash)
  }

  const dirEntries = await readdir(storeRoot, { withFileTypes: true })
  let keptCount = 0
  const removedHashes = []
  let freedBytes = 0

  for (const ent of dirEntries) {
    if (!ent.isDirectory() || !SHA256_DIR_RE.test(ent.name)) continue
    const hashKey = ent.name.toLowerCase()
    if (referenced.has(hashKey)) {
      keptCount++
      continue
    }
    const absDir = path.join(storeRoot, ent.name)
    freedBytes += await computeDirBytes(absDir)
    removedHashes.push(ent.name)
    if (!dryRun) {
      await rm(absDir, { recursive: true, force: true })
    }
  }

  return {
    ok: true,
    dryRun,
    storeRoot,
    keptCount,
    removedCount: removedHashes.length,
    removedHashes,
    freedBytes,
  }
}
