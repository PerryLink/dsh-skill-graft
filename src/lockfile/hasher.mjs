/**
 * @module dsh-skill-graft/lockfile/hasher
 * Directory-level SHA-256 hasher wire-compatible with vercel-labs/skills v2
 * (CRLF->LF text normalization, UTF-8 sorted relative paths, symlink-escape rejection).
 */

import { createHash } from 'node:crypto'
import { lstat, readdir, readFile, realpath, mkdir, writeFile, rename, unlink } from 'node:fs/promises'
import path from 'node:path'

const SKIP_ENTRIES = new Set(['.git', '__pycache__', '__pypackages__', 'metadata.json'])
const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf', '.zip', '.tar', '.gz',
  '.tgz', '.wasm', '.exe', '.dll', '.so', '.dylib', '.bin', '.pyc', '.woff', '.woff2',
])

function isLikelyText(relPath, buf) {
  const ext = path.extname(relPath).toLowerCase()
  if (BINARY_EXTENSIONS.has(ext)) return false
  const sampleLen = Math.min(buf.length, 4096)
  for (let i = 0; i < sampleLen; i++) {
    if (buf[i] === 0) return false
  }
  return true
}

function normalizeLf(buf) {
  const text = buf.toString('utf8').replace(/\r\n/g, '\n')
  return Buffer.from(text, 'utf8')
}

/**
 * Walk a skill directory safely and return UTF-8 sorted relative POSIX paths.
 * Rejects any symlink whose real target escapes the skill root.
 *
 * @param {string} rootDir
 * @returns {Promise<{ files: Array<{ relPath: string, absPath: string, size: number }>, totalBytes: number, symlinkEscapes: string[] }>}
 */
export async function collectSkillFiles(rootDir) {
  const resolvedRoot = await realpath(rootDir)
  const files = []
  const symlinkEscapes = []
  let totalBytes = 0

  async function walk(curDir, relPrefix) {
    const entries = await readdir(curDir, { withFileTypes: true })
    entries.sort((a, b) => Buffer.compare(Buffer.from(a.name, 'utf8'), Buffer.from(b.name, 'utf8')))

    for (const entry of entries) {
      if (SKIP_ENTRIES.has(entry.name)) continue
      const absPath = path.join(curDir, entry.name)
      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name
      const st = await lstat(absPath)

      if (st.isSymbolicLink()) {
        try {
          const target = await realpath(absPath)
          const relToRoot = path.relative(resolvedRoot, target)
          if (relToRoot.startsWith('..') || path.isAbsolute(relToRoot)) {
            symlinkEscapes.push(relPath)
            continue
          }
          const targetStat = await lstat(target)
          if (targetStat.isDirectory()) {
            await walk(target, relPath)
          } else if (targetStat.isFile()) {
            totalBytes += targetStat.size
            files.push({ relPath, absPath: target, size: targetStat.size })
          }
        } catch {
          symlinkEscapes.push(relPath)
        }
        continue
      }

      if (st.isDirectory()) {
        await walk(absPath, relPath)
      } else if (st.isFile()) {
        totalBytes += st.size
        files.push({ relPath, absPath, size: st.size })
      }
    }
  }

  await walk(resolvedRoot, '')
  files.sort((a, b) => Buffer.compare(Buffer.from(a.relPath, 'utf8'), Buffer.from(b.relPath, 'utf8')))
  return { files, totalBytes, symlinkEscapes }
}

/**
 * Compute deterministic v2 SHA-256 hash over a skill folder.
 * Format: for each UTF-8 sorted file, hash `relPath\0byteLen\0normalizedBytes`.
 *
 * @param {string} rootDir
 */
export async function computeSkillFolderHash(rootDir) {
  const { files, totalBytes, symlinkEscapes } = await collectSkillFiles(rootDir)
  if (symlinkEscapes.length > 0) {
    throw new Error(`SYMLINK_ESCAPE: symlink target escapes skill root: ${symlinkEscapes.join(', ')}`)
  }

  const hash = createHash('sha256')
  for (const f of files) {
    const raw = await readFile(f.absPath)
    const content = isLikelyText(f.relPath, raw) ? normalizeLf(raw) : raw
    hash.update(Buffer.from(f.relPath, 'utf8'))
    hash.update(Buffer.from([0]))
    hash.update(Buffer.from(String(content.length), 'utf8'))
    hash.update(Buffer.from([0]))
    hash.update(content)
  }

  return {
    computedHash: hash.digest('hex'),
    fileCount: files.length,
    totalBytes,
  }
}

export async function computeFileSha256(filePath) {
  const raw = await readFile(filePath)
  return createHash('sha256').update(raw).digest('hex')
}

export async function readLockfile(lockfilePath) {
  try {
    const raw = await readFile(lockfilePath, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed && parsed.version === 2 && parsed.skills && typeof parsed.skills === 'object') {
      return parsed
    }
  } catch (e) {
    if (e?.code !== 'ENOENT') throw e
  }
  return { version: 2, skills: {} }
}

const fileWriteQueues = new Map()

/**
 * Atomically write UTF-8 text to `targetPath` via a sibling temp file + rename,
 * serialized per path to prevent concurrent write races or partial JSON corruption.
 *
 * @param {string} targetPath
 * @param {string} payload
 * @param {number} [mode]
 */
export async function writeFileAtomic(targetPath, payload, mode = 0o600) {
  const resolved = path.resolve(targetPath)
  const prev = fileWriteQueues.get(resolved) ?? Promise.resolve()
  const next = prev
    .catch(() => {})
    .then(async () => {
      const dir = path.dirname(resolved)
      await mkdir(dir, { recursive: true, mode: 0o700 })
      const tmpPath = `${resolved}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}.tmp`
      try {
        await writeFile(tmpPath, payload, { encoding: 'utf8', mode })
        await rename(tmpPath, resolved)
      } catch (e) {
        await unlink(tmpPath).catch(() => {})
        throw e
      }
    })
  fileWriteQueues.set(resolved, next)
  try {
    await next
  } finally {
    if (fileWriteQueues.get(resolved) === next) {
      fileWriteQueues.delete(resolved)
    }
  }
}

export async function writeLockfile(lockfilePath, lockData) {
  const payload = `${JSON.stringify({ version: 2, skills: lockData.skills ?? {} }, null, 2)}\n`
  await writeFileAtomic(lockfilePath, payload, 0o600)
}
