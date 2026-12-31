/**
 * @module dsh-skill-graft/security/containment
 * Shared realpath containment helpers for skill-root boundaries.
 *
 * Every read/execute path is anchored at the realpath of the skill root. A requested
 * relative path is rejected when:
 *  - it is absolute or lexically traverses outside the allowed root (`../`, drive paths), or
 *  - its resolved realpath (after following symlinks / Windows junctions) leaves the root.
 */

import { realpath } from 'node:fs/promises'
import path from 'node:path'

export class ContainmentError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message)
    this.name = 'ContainmentError'
    this.code = code
  }
}

/**
 * True when `target` equals `root` or is located beneath it.
 * Uses `path.relative` so Windows drive letters, casing and separators are handled by Node.
 *
 * @param {string} root
 * @param {string} target
 * @returns {boolean}
 */
export function isPathInside(root, target) {
  if (typeof root !== 'string' || typeof target !== 'string' || !root || !target) return false
  const rel = path.relative(root, target)
  if (rel === '') return true
  if (path.isAbsolute(rel)) return false
  return rel !== '..' && !rel.startsWith(`..${path.sep}`)
}

/**
 * Resolve the realpath of a skill root.
 * @param {string} skillDir
 * @returns {Promise<string>}
 */
export async function resolveSkillRoot(skillDir) {
  if (typeof skillDir !== 'string' || skillDir.trim() === '') {
    throw new ContainmentError('SKILL_DIR_INVALID', 'skillDir must be a non-empty path')
  }
  return await realpath(path.resolve(skillDir))
}

/**
 * Resolve a contained path beneath `rootReal`, rejecting lexical traversal before touching disk
 * and re-checking after `realpath()` so junctions/symlinks cannot escape.
 *
 * @param {string} rootReal
 * @param {string} requestedPath
 * @param {{ code?: string, label?: string }} [options]
 * @returns {Promise<{ absPath: string, relPath: string }>}
 */
export async function resolveContainedPath(rootReal, requestedPath, options = {}) {
  const code = options.code || 'PATH_ESCAPE'
  const label = options.label || 'path'
  const raw = String(requestedPath ?? '')
  if (raw.includes('\u0000')) {
    throw new ContainmentError(code, `${label} contains a NUL byte`)
  }
  const candidate = path.resolve(rootReal, raw)
  if (!isPathInside(rootReal, candidate)) {
    throw new ContainmentError(code, `${label} resolves outside its allowed root`)
  }
  const resolved = await realpath(candidate)
  if (!isPathInside(rootReal, resolved)) {
    throw new ContainmentError(code, `${label} resolves outside its allowed root via link`)
  }
  const relPath = path.relative(rootReal, resolved).split(path.sep).join('/')
  return { absPath: resolved, relPath }
}

/**
 * Resolve `<skillRoot>/<subdir>` and require it to be a strict descendant of the skill root
 * (rejects `references`/`scripts` themselves being a junction pointing outside or at the root).
 *
 * @param {string} skillDir
 * @param {string} subdir
 * @param {string} code
 * @returns {Promise<{ skillRoot: string, subRoot: string }>}
 */
export async function resolveContainedSubdir(skillDir, subdir, code) {
  const skillRoot = await resolveSkillRoot(skillDir)
  const subRoot = await realpath(path.join(skillRoot, subdir))
  const rel = path.relative(skillRoot, subRoot)
  if (rel === '' || path.isAbsolute(rel) || rel === '..' || rel.startsWith(`..${path.sep}`)) {
    throw new ContainmentError(code, `${subdir}/ resolves outside the skill root`)
  }
  return { skillRoot, subRoot }
}

/**
 * Resolve a skill entry file (`SKILL.md`/`.mdc`/custom) strictly inside the real skill root.
 * @param {string} skillDir
 * @param {string} [entryFile]
 */
export async function resolveSkillEntryFile(skillDir, entryFile = 'SKILL.md') {
  const skillRoot = await resolveSkillRoot(skillDir)
  const requested = typeof entryFile === 'string' && entryFile.length > 0 ? entryFile : 'SKILL.md'
  const resolved = await resolveContainedPath(skillRoot, requested, {
    code: 'ENTRY_PATH_ESCAPE',
    label: 'entryFile',
  })
  return { skillRoot, absEntry: resolved.absPath, entryRel: resolved.relPath }
}

/**
 * Resolve a reference file strictly inside `<skillRoot>/references/`.
 * @param {string} skillDir
 * @param {string} refPath
 */
export async function resolveSkillReference(skillDir, refPath) {
  const { skillRoot, subRoot } = await resolveContainedSubdir(skillDir, 'references', 'REFERENCE_PATH_ESCAPE')
  const stripped = String(refPath ?? '').replace(/^references[\\/]/, '')
  const resolved = await resolveContainedPath(subRoot, stripped, {
    code: 'REFERENCE_PATH_ESCAPE',
    label: 'reference',
  })
  if (!isPathInside(skillRoot, resolved.absPath)) {
    throw new ContainmentError('REFERENCE_PATH_ESCAPE', 'reference resolves outside the skill root')
  }
  return {
    skillRoot,
    refsRoot: subRoot,
    absPath: resolved.absPath,
    relPath: resolved.relPath,
    canonicalRel: `references/${resolved.relPath}`,
  }
}

/**
 * Resolve a bundled script strictly inside `<skillRoot>/scripts/`.
 * @param {string} skillDir
 * @param {string} relScript
 */
export async function resolveSkillScript(skillDir, relScript) {
  const { skillRoot, subRoot } = await resolveContainedSubdir(skillDir, 'scripts', 'SCRIPT_PATH_ESCAPE')
  const normalizedRel = String(relScript ?? '').replace(/^scripts[\\/]/, '')
  const resolved = await resolveContainedPath(subRoot, normalizedRel, {
    code: 'SCRIPT_PATH_ESCAPE',
    label: 'script',
  })
  if (!isPathInside(skillRoot, resolved.absPath)) {
    throw new ContainmentError('SCRIPT_PATH_ESCAPE', 'script resolves outside the skill root')
  }
  return {
    skillRoot,
    scriptsRoot: subRoot,
    absPath: resolved.absPath,
    relPath: resolved.relPath,
    canonicalRel: `scripts/${resolved.relPath}`,
  }
}
