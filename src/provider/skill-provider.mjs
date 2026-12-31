/**
 * @module dsh-skill-graft/provider/skill-provider
 * Cordis 4.3 / DSH 0.4.1-alpha.1 SkillProvider (rank 250) with:
 * - canonical SkillCandidate shape (`rank`, `locator`, `source`, `provider`, `resourceBase: { kind: 'directory', path }`)
 * - stable candidate object identity for `get(candidate, options)`
 * - per-skill fault isolation, collision disambiguation, quarantine enforcement
 * - contained `references/` reader and synchronous passive-rules cache
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { parseSkillDocument, classifySkillArchetype, toKebabCase } from '../normalizer/frontmatter.mjs'
import { buildCompactionSafeBody } from '../normalizer/section-chunker.mjs'
import { adaptSkillBodyForDsh } from '../normalizer/ptc-adapter.mjs'
import { isPtcMode } from '../runtime.mjs'
import { resolveSkillEntryFile, resolveSkillReference } from '../security/containment.mjs'

export const GRAFT_PROVIDER_RANK = 250
export const GRAFT_PROVIDER_NAME = 'perrylink-skill-graft'

const MAX_REFERENCE_CHARS = 8000

function parseDisallowedTools(rawFields) {
  const raw = rawFields?.['disallowed-tools'] ?? rawFields?.disallowedTools
  if (!raw) return []
  if (Array.isArray(raw)) return raw.map((v) => String(v).trim()).filter(Boolean)
  return String(raw)
    .split(/[,\s]+/)
    .map((v) => v.trim())
    .filter(Boolean)
}

/**
 * Create a fault-isolated GraftSkillProvider aligned with DSH 0.4.1-alpha.1 SkillProvider contract.
 * @param {{
 *   ctx?: any,
 *   getEntries: () => Array<{
 *     name: string,
 *     sourceType: string,
 *     skillDir: string,
 *     entryFile?: string,
 *     trustTier: 'quarantined' | 'sandboxed' | 'trusted',
 *     hasScripts?: boolean,
 *     hasMcp?: boolean,
 *     graduatedBundle?: string | null,
 *   }>,
 *   getReservedNames?: () => Set<string>,
 *   projectDir?: () => string,
 *   onActivate?: (record: any) => void,
 *   auditEntry?: (entry: any) => Promise<{
 *     ok: boolean,
 *     code?: string,
 *     message?: string,
 *     findings?: any[],
 *     trustTier?: string,
 *     recommendedTier?: string,
 *     securityGrade?: string,
 *   } | null>,
 * }} deps
 */
export function createGraftSkillProvider(deps) {
  const diagnostics = new Map()
  const sectionCache = new Map()
  // absEntryPath -> { candidate, effectiveName, trustTier, record }
  const owned = new Map()
  let passiveRulesCache = []
  let invalidateFn = null
  let debounceTimer = null

  function scheduleInvalidate(delayMs = 150) {
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      if (typeof invalidateFn === 'function') invalidateFn()
    }, delayMs)
    if (typeof debounceTimer.unref === 'function') debounceTimer.unref()
  }

  function resolveName(baseName, sourceType, reservedNames) {
    if (!reservedNames || !reservedNames.has(baseName)) {
      return { effectiveName: baseName, collidedWith: null }
    }
    const disambiguated = toKebabCase(`graft-${sourceType || 'ext'}-${baseName}`)
    return { effectiveName: disambiguated, collidedWith: baseName }
  }

  async function loadRecord(entry, reservedNames) {
    try {
      // Anchor at the real skill root and reject traversal/junction escapes for the entry file.
      const { absEntry } = await resolveSkillEntryFile(entry.skillDir, entry.entryFile || 'SKILL.md')
      const raw = await readFile(absEntry, 'utf8')
      const isMdc = absEntry.toLowerCase().endsWith('.mdc')
      const parsed = parseSkillDocument(raw, { fallbackName: entry.name, isMdc })
      const archetype = classifySkillArchetype(parsed, { hasScripts: entry.hasScripts, hasMcp: entry.hasMcp })
      const { effectiveName, collidedWith } = resolveName(parsed.name, entry.sourceType, reservedNames)
      const disallowedTools =
        Array.isArray(parsed.disallowedTools) && parsed.disallowedTools.length > 0
          ? parsed.disallowedTools
          : parseDisallowedTools(parsed.rawFields)

      const adapted = adaptSkillBodyForDsh(parsed.body, {
        skillDir: entry.skillDir,
        projectDir: typeof deps.projectDir === 'function' ? deps.projectDir() : '.',
        ptcMode: isPtcMode(deps.ctx),
        hasScripts: entry.hasScripts,
        archetype,
        droppedFields: parsed.droppedFields,
      })

      const chunked = buildCompactionSafeBody(effectiveName, adapted.body)
      sectionCache.set(effectiveName, {
        skillDir: entry.skillDir,
        absEntry,
        sections: chunked.sections,
        archetype,
        trustTier: entry.trustTier,
        collidedWith,
        droppedFields: parsed.droppedFields,
        droppedFieldDetails: parsed.droppedFieldDetails,
        runtimeLint: adapted.runtimeLint,
        disallowedTools,
        globs: parsed.globs,
        alwaysApply: parsed.alwaysApply,
        rawBody: parsed.body,
      })

      // Quarantined skills consume 0 model-catalog tokens until promoted by user
      const modelInvocable = entry.trustTier === 'quarantined' ? false : parsed.invocation.modelInvocable
      const resourceBase = { kind: 'directory', path: entry.skillDir }
      const metadata = {
        provider: GRAFT_PROVIDER_NAME,
        sourceType: entry.sourceType,
        archetype,
        trustTier: entry.trustTier,
        chunked: chunked.chunked,
        totalChars: chunked.totalChars,
        collidedWith,
        droppedFields: parsed.droppedFields,
        droppedFieldDetails: parsed.droppedFieldDetails,
        runtimeLint: adapted.runtimeLint,
        disallowedTools,
        globs: parsed.globs,
        alwaysApply: parsed.alwaysApply,
      }

      diagnostics.delete(entry.name)
      return {
        absEntry,
        effectiveName,
        description: parsed.description,
        invocation: {
          modelInvocable,
          userInvocable: parsed.invocation.userInvocable,
        },
        provider: GRAFT_PROVIDER_NAME,
        source: entry.sourceType || 'graft',
        resourceBase,
        rank: GRAFT_PROVIDER_RANK,
        locator: { path: absEntry, name: effectiveName },
        path: absEntry,
        content: chunked.renderedBody,
        body: chunked.renderedBody,
        metadata,
      }
    } catch (e) {
      diagnostics.set(entry.name, {
        code: e?.code === 'ENTRY_PATH_ESCAPE' ? 'ENTRY_PATH_ESCAPE' : 'LOAD_ERROR',
        message: e instanceof Error ? e.message : String(e),
      })
      return null
    }
  }

  async function list(options = {}) {
    options?.signal?.throwIfAborted?.()
    const entries = deps.getEntries().filter((e) => !e.graduatedBundle)
    const reservedNames = typeof deps.getReservedNames === 'function' ? deps.getReservedNames() : new Set()
    const candidates = []
    const nextPassive = []
    const seenPaths = new Set()

    for (const entry of entries) {
      options?.signal?.throwIfAborted?.()
      let effectiveEntry = entry
      if (typeof deps.auditEntry === 'function') {
        let verdict = null
        try {
          verdict = await deps.auditEntry(entry)
        } catch (e) {
          verdict = {
            ok: false,
            code: 'AUDIT_ERROR',
            message: e instanceof Error ? e.message : String(e),
          }
        }
        if (verdict && verdict.ok === false) {
          diagnostics.set(entry.name, {
            code: verdict.code || 'SECURITY_BLOCKED',
            message: verdict.message || `Skill "${entry.name}" failed the direct-configuration security audit.`,
            findings: Array.isArray(verdict.findings) ? verdict.findings : [],
          })
          continue
        }
        if (verdict && typeof verdict.trustTier === 'string') {
          effectiveEntry = { ...entry, trustTier: verdict.trustTier }
        }
      }
      const rec = await loadRecord(effectiveEntry, reservedNames)
      if (!rec) continue

      if (rec.metadata.archetype === 'passive-rule') {
        if (rec.metadata.trustTier !== 'quarantined') {
          const cached = sectionCache.get(rec.effectiveName)
          nextPassive.push({
            name: rec.effectiveName,
            globs: cached?.globs ?? [],
            alwaysApply: Boolean(cached?.alwaysApply),
            body: cached?.rawBody ?? rec.content,
          })
        }
        continue
      }

      seenPaths.add(rec.absEntry)
      const prev = owned.get(rec.absEntry)
      const fingerprint = `${rec.invocation.modelInvocable}:${rec.metadata.chunked}:${rec.metadata.disallowedTools.join(',')}`
      let candidate
      if (
        prev &&
        prev.effectiveName === rec.effectiveName &&
        prev.trustTier === rec.metadata.trustTier &&
        prev.description === rec.description &&
        prev.fingerprint === fingerprint
      ) {
        candidate = prev.candidate
        prev.candidate.metadata = rec.metadata
        prev.candidate.invocation = rec.invocation
        prev.record = rec
      } else {
        candidate = {
          name: rec.effectiveName,
          description: rec.description,
          invocation: rec.invocation,
          provider: rec.provider,
          source: rec.source,
          resourceBase: rec.resourceBase,
          rank: rec.rank,
          locator: rec.locator,
          path: rec.path,
          metadata: rec.metadata,
        }
        owned.set(rec.absEntry, {
          candidate,
          effectiveName: rec.effectiveName,
          trustTier: rec.metadata.trustTier,
          description: rec.description,
          fingerprint,
          record: rec,
        })
      }
      candidates.push(candidate)
    }

    for (const p of [...owned.keys()]) {
      if (!seenPaths.has(p)) owned.delete(p)
    }
    passiveRulesCache = nextPassive
    return candidates
  }

  async function listPassiveRules() {
    await list()
    return [...passiveRulesCache]
  }

  function getPassiveRulesSync() {
    return passiveRulesCache
  }

  /**
   * DSH 0.4.1-alpha.1 `get(candidate, options)` contract, plus string-name lookup for internal callers.
   * Returns full loaded skill (`content` + `body` alias, `resourceBase: { kind: 'directory', path }`).
   *
   * @param {string | { locator?: { path?: string }, name?: string }} candidateOrName
   * @param {{ signal?: AbortSignal }} [options]
   */
  async function get(candidateOrName, options = {}) {
    options?.signal?.throwIfAborted?.()

    let rec = null
    if (candidateOrName && typeof candidateOrName === 'object') {
      const locPath = candidateOrName?.locator?.path
      const prev = locPath ? owned.get(locPath) : undefined
      if (!prev || prev.candidate !== candidateOrName) return undefined
      rec = prev.record
    } else if (typeof candidateOrName === 'string') {
      if (owned.size === 0) await list(options)
      let hit = [...owned.values()].find((v) => v.effectiveName === candidateOrName)
      if (!hit) {
        await list(options)
        hit = [...owned.values()].find((v) => v.effectiveName === candidateOrName)
      }
      rec = hit?.record ?? null
    }

    if (!rec) return typeof candidateOrName === 'object' ? undefined : null

    const loaded = {
      name: rec.effectiveName,
      description: rec.description,
      invocation: rec.invocation,
      provider: rec.provider,
      source: rec.source,
      resourceBase: rec.resourceBase,
      content: rec.content,
      body: rec.body,
      path: rec.path,
      metadata: rec.metadata,
    }
    if (typeof deps.onActivate === 'function') {
      deps.onActivate(loaded, options)
    }
    return loaded
  }

  async function readSection(name, sectionId) {
    let cached = sectionCache.get(name)
    if (!cached) {
      await list()
      cached = sectionCache.get(name)
    }
    if (!cached) return null
    const hit = cached.sections.find((s) => s.id === sectionId)
    if (!hit) return null
    return {
      name,
      sectionId: hit.id,
      title: hit.title,
      chars: hit.chars,
      content: hit.content,
    }
  }

  /**
   * Read an auxiliary file strictly contained inside `<skillDir>/references/`.
   * Defends against `../` path traversal and symlink/junction escapes anchored at the
   * skill-root realpath (see security/containment.mjs).
   *
   * @param {string} name
   * @param {string} refPath
   */
  async function readReference(name, refPath) {
    let cached = sectionCache.get(name)
    if (!cached) {
      await list()
      cached = sectionCache.get(name)
    }
    if (!cached) return { ok: false, code: 'SKILL_NOT_FOUND' }

    try {
      // Anchor at the skill root realpath (not realpath(references/)) so a references junction
      // pointing outside the skill root, or a nested junction inside references/, is rejected.
      const resolvedRef = await resolveSkillReference(cached.skillDir, refPath)
      const raw = await readFile(resolvedRef.absPath, 'utf8')
      const content = raw.length > MAX_REFERENCE_CHARS ? `${raw.slice(0, MAX_REFERENCE_CHARS)}\n...[truncated]` : raw
      return {
        ok: true,
        name,
        sectionId: resolvedRef.canonicalRel,
        title: path.basename(resolvedRef.absPath),
        chars: content.length,
        content,
      }
    } catch (e) {
      return {
        ok: false,
        code: e?.code === 'ENOENT' ? 'REFERENCE_NOT_FOUND' : 'REFERENCE_PATH_ESCAPE',
      }
    }
  }

  function getDisallowedTools(name) {
    return sectionCache.get(name)?.disallowedTools ?? []
  }

  function getSectionIdsSync(name) {
    const cached = sectionCache.get(name)
    return cached ? cached.sections.map((s) => s.id) : []
  }

  function bindControl(control) {
    invalidateFn = typeof control?.invalidate === 'function' ? control.invalidate : null
    return {
      name: GRAFT_PROVIDER_NAME,
      rank: GRAFT_PROVIDER_RANK,
      list,
      get,
    }
  }

  function dispose() {
    if (debounceTimer) {
      clearTimeout(debounceTimer)
      debounceTimer = null
    }
    invalidateFn = null
  }

  return {
    bindControl,
    list,
    listPassiveRules,
    getPassiveRulesSync,
    get,
    readSection,
    readReference,
    getDisallowedTools,
    getSectionIdsSync,
    scheduleInvalidate,
    getDiagnostics: () => Object.fromEntries(diagnostics.entries()),
    dispose,
  }
}
