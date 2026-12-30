/**
 * @module dsh-skill-graft/provider/skill-provider
 * Cordis 4.3 SkillProvider (rank 250) with per-skill fault isolation,
 * collision disambiguation against built-in/higher-priority skills,
 * quarantine enforcement, contained `references/` reader, and debounced catalog invalidation.
 */

import { readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import { parseSkillDocument, classifySkillArchetype, toKebabCase } from '../normalizer/frontmatter.mjs'
import { buildCompactionSafeBody } from '../normalizer/section-chunker.mjs'
import { adaptSkillBodyForDsh } from '../normalizer/ptc-adapter.mjs'
import { isPtcMode } from '../runtime.mjs'

export const GRAFT_PROVIDER_RANK = 250
export const GRAFT_PROVIDER_NAME = 'perrylink-skill-graft'

const MAX_REFERENCE_CHARS = 8000

function parseDisallowedTools(frontmatter) {
  const raw = frontmatter?.['disallowed-tools'] ?? frontmatter?.disallowedTools
  if (!raw) return []
  if (Array.isArray(raw)) return raw.map((v) => String(v).trim()).filter(Boolean)
  return String(raw)
    .split(/[,\s]+/)
    .map((v) => v.trim())
    .filter(Boolean)
}

/**
 * Create a fault-isolated GraftSkillProvider backed by an in-memory registry snapshot.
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
 * }} deps
 */
export function createGraftSkillProvider(deps) {
  const diagnostics = new Map()
  const sectionCache = new Map()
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
      const absEntry = path.join(entry.skillDir, entry.entryFile || 'SKILL.md')
      const raw = await readFile(absEntry, 'utf8')
      const isMdc = absEntry.toLowerCase().endsWith('.mdc')
      const parsed = parseSkillDocument(raw, { fallbackName: entry.name, isMdc })
      const archetype = classifySkillArchetype(parsed, { hasScripts: entry.hasScripts, hasMcp: entry.hasMcp })
      const { effectiveName, collidedWith } = resolveName(parsed.name, entry.sourceType, reservedNames)
      const disallowedTools = parseDisallowedTools(parsed.rawFields)

      const adapted = adaptSkillBodyForDsh(parsed.body, {
        skillDir: entry.skillDir,
        projectDir: typeof deps.projectDir === 'function' ? deps.projectDir() : '.',
        ptcMode: isPtcMode(deps.ctx),
        hasScripts: entry.hasScripts,
        droppedFields: parsed.droppedFields,
      })

      const chunked = buildCompactionSafeBody(effectiveName, adapted.body)
      sectionCache.set(effectiveName, {
        skillDir: entry.skillDir,
        sections: chunked.sections,
        archetype,
        trustTier: entry.trustTier,
        collidedWith,
        droppedFields: parsed.droppedFields,
        disallowedTools,
        globs: parsed.globs,
        alwaysApply: parsed.alwaysApply,
        rawBody: parsed.body,
      })

      // Quarantined skills consume 0 model-catalog tokens until promoted by user
      const modelInvocable = entry.trustTier === 'quarantined' ? false : parsed.invocation.modelInvocable

      diagnostics.delete(entry.name)
      return {
        name: effectiveName,
        description: parsed.description,
        body: chunked.renderedBody,
        resourceBase: entry.skillDir,
        invocation: {
          modelInvocable,
          userInvocable: parsed.invocation.userInvocable,
        },
        metadata: {
          provider: GRAFT_PROVIDER_NAME,
          sourceType: entry.sourceType,
          archetype,
          trustTier: entry.trustTier,
          chunked: chunked.chunked,
          totalChars: chunked.totalChars,
          collidedWith,
          droppedFields: parsed.droppedFields,
          disallowedTools,
          globs: parsed.globs,
          alwaysApply: parsed.alwaysApply,
        },
      }
    } catch (e) {
      diagnostics.set(entry.name, {
        code: 'LOAD_ERROR',
        message: e instanceof Error ? e.message : String(e),
      })
      return null
    }
  }

  async function list() {
    const entries = deps.getEntries().filter((e) => !e.graduatedBundle)
    const reservedNames = typeof deps.getReservedNames === 'function' ? deps.getReservedNames() : new Set()
    const results = []
    for (const entry of entries) {
      const rec = await loadRecord(entry, reservedNames)
      // Keep passive .mdc rules out of ctx.skills catalog; they route via systemPrompt.context
      if (rec && rec.metadata.archetype !== 'passive-rule') {
        results.push(rec)
      }
    }
    return results
  }

  async function listPassiveRules() {
    const entries = deps.getEntries().filter((e) => !e.graduatedBundle)
    const reservedNames = typeof deps.getReservedNames === 'function' ? deps.getReservedNames() : new Set()
    const rules = []
    for (const entry of entries) {
      const rec = await loadRecord(entry, reservedNames)
      if (rec && rec.metadata.archetype === 'passive-rule' && rec.metadata.trustTier !== 'quarantined') {
        const cached = sectionCache.get(rec.name)
        rules.push({
          name: rec.name,
          globs: cached?.globs ?? [],
          alwaysApply: Boolean(cached?.alwaysApply),
          body: cached?.rawBody ?? rec.body,
        })
      }
    }
    return rules
  }

  async function get(name) {
    const all = await list()
    const found = all.find((s) => s.name === name) ?? null
    if (found && typeof deps.onActivate === 'function') {
      deps.onActivate(found)
    }
    return found
  }

  function readSection(name, sectionId) {
    const cached = sectionCache.get(name)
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
   * Defends against `../` path traversal and symlink escapes via `realpath()`.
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
      const refsRoot = await realpath(path.join(cached.skillDir, 'references'))
      const stripped = String(refPath ?? '').replace(/^references[\\/]/, '')
      const candidate = path.resolve(refsRoot, stripped)
      const resolved = await realpath(candidate)
      const rel = path.relative(refsRoot, resolved)
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        return { ok: false, code: 'REFERENCE_PATH_ESCAPE' }
      }
      const raw = await readFile(resolved, 'utf8')
      const content = raw.length > MAX_REFERENCE_CHARS ? `${raw.slice(0, MAX_REFERENCE_CHARS)}\n...[truncated]` : raw
      const canonicalRel = `references/${rel.replace(/\\/g, '/')}`
      return {
        ok: true,
        name,
        sectionId: canonicalRel,
        title: path.basename(resolved),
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
    get,
    readSection,
    readReference,
    getDisallowedTools,
    scheduleInvalidate,
    getDiagnostics: () => Object.fromEntries(diagnostics.entries()),
    dispose,
  }
}
