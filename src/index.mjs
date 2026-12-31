/**
 * @module dsh-skill-graft
 * DSH 0.4.1-alpha.1 native external Skill graft runtime, security gate, dual-mode PTC tools,
 * monotonic ctx.tools.guard(), passive .mdc systemPrompt.context, isolated fork runner,
 * LEV-7 background Jobs, and native graduation engine.
 */

import path from 'node:path'
import {
  isFiberLive,
  registerSafeEffect,
  withOptionalService,
  provideServiceCompat,
  isAbortCancellation,
  toErrorMessage,
  createDualModeTool,
  ok,
  err,
  combineAbortSignals,
} from './runtime.mjs'
import { createVolatileConfig, graftConfigSchema } from './config.mjs'
import { computeSkillFolderHash, readLockfile, writeLockfile, writeFileAtomic } from './lockfile/hasher.mjs'
import {
  resolveDefaultHomeLockfile,
  admitSkillToStore,
  loadEntriesFromLockfile,
  updateLockfileEntry,
  removeSkillFromLock,
  gcOrphanStoreDirs,
} from './lockfile/store.mjs'
import { auditSkillDirectory } from './security/rules.mjs'
import { resolveSkillEntryFile } from './security/containment.mjs'
import { createGraftSkillProvider } from './provider/skill-provider.mjs'
import {
  selectPassiveRulesForFiles,
  formatPassiveRulesContext,
  formatActiveSkillsAnchor,
  normalizePathForGlob,
  registerPassiveRuleHook,
} from './provider/passive-rules.mjs'
import {
  GLOBAL_GUARD_SCOPE,
  extractSessionKey,
  createSkillToolGuard,
  createGraftSessionProjection,
  mapDisallowedToolsToDsh,
} from './guard/tool-guard.mjs'
import { rankSkillsBm25 } from './search/bm25.mjs'
import { runGraftedScript } from './runner/script-runner.mjs'
import { runForkedGraftSkill } from './fork/fork-runner.mjs'
import { createSkillTelemetry, graduateSkillToNativeBundle } from './graduate/graduator.mjs'
import { handleGraftCommand, tokenizeCommandArgs } from './commands.mjs'
import {
  discoverNestedSkills,
  discoverCursorRules,
  discoverTraeRules,
  discoverWindsurfRules,
  inspectClaudePluginBundle,
  scanLocalAgentRoots,
} from './importers/local-agents.mjs'
import {
  isMcpSkillResource,
  discoverMcpSkills,
  fetchMcpSkillDocument,
  materializeMcpSkillToStore,
} from './importers/mcp-skills.mjs'
import {
  parseGeminiExtensionManifest,
  parsePiPackageManifest,
  deduplicateRulesSemantically,
  SOURCE_PRIORITY,
  SOURCE_PRIORITY_ALIASES,
  sourcePriorityFor,
} from './importers/external-manifests.mjs'
import { DROPPED_FIELD_SEVERITY, DROPPED_FIELD_HINTS } from './normalizer/frontmatter.mjs'
import { lintSkillRuntimeCompatibility } from './normalizer/ptc-adapter.mjs'
import {
  parseSourceSpecifier,
  buildGitEnv,
  importFromGitHub,
  importFromSkillsSh,
  importFromClawHub,
  importFromSource,
} from './importers/remote.mjs'

export const name = 'perrylink-skill-graft'
// Cordis 4.3 & 4.0-rc.17+ (#501/#503/#508): static disjoint inject/provide + Standard Schema V1 `schema`.
export const inject = []
export const provide = ['perrylinkSkillGraft']
export const schema = graftConfigSchema

/**
 * Read the host working directory without touching an uninjected Cordis service proxy.
 * Host 0.4.1-alpha.1 exposes `workingDirectory` as a service object whose
 * `defaultDirectory` is the deployment fallback string.
 * @param {any} ctx
 * @returns {string | undefined}
 */
function getWorkingDirectory(ctx) {
  const wd = typeof ctx?.get === 'function' ? ctx.get('workingDirectory') : ctx?.workingDirectory
  if (typeof wd === 'string') return wd
  if (typeof wd?.defaultDirectory === 'string') return wd.defaultDirectory
  return undefined
}

export function buildGraftTools(service, ctx) {
  const graftSearch = createDualModeTool({
    name: 'graft_search',
    description: 'Search grafted external skills by keyword, source type, or archetype.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: { type: 'string', description: 'Keyword to match against skill name or description.' },
        includeQuarantined: { type: 'boolean', description: 'Include quarantined skills in results.' },
      },
    },
    outputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['ok', 'count', 'items'],
      properties: {
        ok: { type: 'boolean' },
        count: { type: 'integer' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['name', 'description', 'archetype', 'trustTier', 'chunked'],
            properties: {
              name: { type: 'string' },
              description: { type: 'string' },
              archetype: { type: 'string' },
              trustTier: { type: 'string' },
              chunked: { type: 'boolean' },
            },
          },
        },
      },
    },
    isConcurrencySafe: () => true,
    render: (_args, res) => [{ type: 'text', text: `Found ${res.count} grafted skill(s).` }],
    async execute(input) {
      const q = String(input?.query ?? '').trim()
      const includeQ = Boolean(input?.includeQuarantined)
      const all = await service.list()
      const eligible = all.filter((s) => includeQ || s.metadata.trustTier !== 'quarantined')
      const ranked = rankSkillsBm25(eligible, q)
      const items = ranked.map(({ item: s }) => ({
        name: s.name,
        description: s.description,
        archetype: s.metadata.archetype,
        trustTier: s.metadata.trustTier,
        chunked: s.metadata.chunked,
      }))
      return { ok: true, count: items.length, items }
    },
  })

  const graftReadSection = createDualModeTool({
    name: 'graft_read_section',
    description: 'Read a chunked skill section by sectionId or a contained references/ file by referencePath.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['name'],
      properties: {
        name: { type: 'string', description: 'Effective grafted skill name.' },
        sectionId: { type: 'string', description: 'Section identifier from the skill Section Index.' },
        referencePath: { type: 'string', description: 'Relative path inside references/ (e.g. references/guide.md).' },
      },
    },
    outputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['ok', 'name', 'sectionId', 'title', 'chars', 'content'],
      properties: {
        ok: { type: 'boolean' },
        name: { type: 'string' },
        sectionId: { type: 'string' },
        title: { type: 'string' },
        chars: { type: 'integer' },
        content: { type: 'string' },
        recoveryHint: { type: 'string' },
      },
    },
    isConcurrencySafe: () => true,
    render: (_args, res) => [
      {
        type: 'text',
        text: res.ok
          ? `Section ${res.sectionId}: ${res.title} (${res.chars} chars)`
          : `Section or reference not found${res.recoveryHint ? ` (${res.recoveryHint})` : ''}`,
      },
    ],
    async execute(input, execCtx) {
      const requestedName = String(input.name ?? input.skill ?? '').trim()
      service.recordUsage(requestedName, 'invoke')
      if (typeof input.referencePath === 'string' && input.referencePath.trim()) {
        const refRes = await service.readReference(requestedName, input.referencePath.trim())
        if (!refRes.ok) {
          const recoveryHint =
            refRes.code === 'REFERENCE_PATH_ESCAPE'
              ? 'Path must stay inside references/ without ../ traversal.'
              : refRes.code === 'SKILL_NOT_FOUND'
                ? 'Skill not registered; call graft_search to list available grafted skills.'
                : 'Reference file not found under references/.'
          return { ok: false, name: requestedName, sectionId: input.referencePath, title: '', chars: 0, content: '', recoveryHint }
        }
        return refRes
      }
      if (typeof input.sectionId === 'string' && input.sectionId.trim()) {
        const hit = await service.readSection(requestedName, input.sectionId.trim())
        if (hit) {
          service.recordSectionRead?.(execCtx, requestedName, hit.sectionId)
          return { ok: true, ...hit }
        }
      }
      const available = service.getSectionIdsSync?.(requestedName) ?? []
      const recoveryHint =
        available.length > 0
          ? `Available sectionIds: ${available.join(', ')}`
          : 'Skill not found or not chunked; call graft_search to verify the skill name.'
      return {
        ok: false,
        name: requestedName,
        sectionId: String(input.sectionId ?? input.referencePath ?? ''),
        title: '',
        chars: 0,
        content: '',
        recoveryHint,
      }
    },
  })

  const graftInspect = createDualModeTool({
    name: 'graft_inspect',
    description: 'Run Layer 1 static supply-chain security audit and v2 SHA-256 hash on a local external skill folder.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['skillDir'],
      properties: {
        skillDir: { type: 'string', description: 'Absolute path to the external skill directory.' },
        sourceType: { type: 'string', description: 'Origin type (github, skills-sh, clawhub, local).' },
      },
    },
    outputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['ok', 'securityGrade', 'recommendedTier', 'computedHash', 'errorCount', 'warningCount'],
      properties: {
        ok: { type: 'boolean' },
        securityGrade: { type: 'string' },
        recommendedTier: { type: 'string' },
        computedHash: { type: 'string' },
        errorCount: { type: 'integer' },
        warningCount: { type: 'integer' },
      },
    },
    isConcurrencySafe: () => true,
    render: (_args, res) => [
      {
        type: 'text',
        text: `Audit: ${res.securityGrade} (tier=${res.recommendedTier}, errors=${res.errorCount}, warns=${res.warningCount})`,
      },
    ],
    async execute(input) {
      const audit = await auditSkillDirectory(input.skillDir, { sourceType: input.sourceType })
      let computedHash = ''
      if (audit.ok) {
        const hashed = await computeSkillFolderHash(input.skillDir)
        computedHash = hashed.computedHash
      }
      return {
        ok: audit.ok,
        securityGrade: audit.securityGrade,
        recommendedTier: audit.recommendedTier,
        computedHash,
        errorCount: audit.counts.error,
        warningCount: audit.counts.warning,
      }
    },
  })

  const graftRunScript = createDualModeTool({
    name: 'graft_run_script',
    description: 'Execute a bundled skill script in a scrubbed sandbox with SHA-256 approval and optional background Jobs.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['skill', 'script'],
      properties: {
        skill: { type: 'string', description: 'Grafted skill name.' },
        script: { type: 'string', description: 'Relative script path inside scripts/.' },
        args: { type: 'array', items: { type: 'string' }, description: 'CLI arguments passed to the script.' },
        timeoutMs: { type: 'integer', description: 'Execution timeout in milliseconds.' },
        background: { type: 'boolean', description: 'Delegate long script to DSH background Jobs (LEV-7).' },
      },
    },
    outputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['ok', 'code', 'stdout', 'stderr', 'exitCode'],
      properties: {
        ok: { type: 'boolean' },
        code: { type: 'string' },
        jobId: { type: 'string' },
        stdout: { type: 'string' },
        stderr: { type: 'string' },
        exitCode: { type: 'integer' },
        recoveryHint: { type: 'string' },
      },
    },
    isConcurrencySafe: () => false,
    render: (_args, res) => [
      {
        type: 'text',
        text:
          res.code === 'JOB_STARTED'
            ? `Script started in background job ${res.jobId}`
            : res.ok
              ? `Script OK (exit ${res.exitCode})`
              : `Script failed (${res.code}): ${String(res.stderr ?? '').slice(0, 120)}${res.recoveryHint ? ` | Hint: ${res.recoveryHint}` : ''}`,
      },
    ],
    async execute(input, execCtx) {
      // Direct-config entries are audited before any script execution decision.
      let auditResult = null
      if (typeof service.ensureEntryAudited === 'function') {
        auditResult = await service.ensureEntryAudited(input.skill).catch(() => null)
      }
      const entry = service.getEntry(input.skill)
      if (entry && auditResult && auditResult.ok === false) {
        entry.auditBlocked = true
        entry.auditFindings = Array.isArray(auditResult.findings) ? auditResult.findings : []
      }
      if (!entry) {
        return {
          ok: false,
          code: 'NOT_FOUND',
          stdout: '',
          stderr: `Skill "${input.skill}" not registered.`,
          exitCode: -1,
          recoveryHint: 'Call graft_search to list available grafted skills.',
        }
      }
      service.recordUsage(input.skill, 'script')
      const res = await runGraftedScript(ctx, entry, input, {
        agent: execCtx?.agent,
        signal: execCtx?.signal,
        async onApprove(canonicalRel, fileSha256) {
          await service.recordScriptApproval(input.skill, canonicalRel, fileSha256)
        },
      })
      if (!res.ok && !res.recoveryHint) {
        if (res.code === 'QUARANTINED_BLOCKED') {
          res.recoveryHint = `Ask the user to promote the skill via /graft trust ${input.skill} sandboxed.`
        } else if (res.code === 'SCRIPT_PATH_ESCAPE') {
          res.recoveryHint = 'Pass a relative script path contained inside scripts/ (without ../).'
        } else if (res.code === 'APPROVAL_DENIED' || res.code === 'ASK_TIMED_OUT') {
          res.recoveryHint = 'Execution requires explicit user approval; do not retry without user confirmation.'
        }
      }
      return res
    },
  })

  const graftRunForked = createDualModeTool({
    name: 'graft_run_forked',
    description: 'Run a context:fork external skill in an isolated DSH 0.4.x agent with read-only tools.guard.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['skill', 'task'],
      properties: {
        skill: { type: 'string', description: 'Effective grafted skill name.' },
        task: { type: 'string', description: 'Focused task prompt for the isolated subagent.' },
        readOnly: { type: 'boolean', description: 'Enforce read-only tools.guard (default true).' },
      },
    },
    outputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['ok', 'mode', 'skill', 'readOnly', 'summary'],
      properties: {
        ok: { type: 'boolean' },
        mode: { type: 'string' },
        skill: { type: 'string' },
        readOnly: { type: 'boolean' },
        summary: { type: 'string' },
      },
    },
    isConcurrencySafe: () => true,
    render: (_args, res) => [
      {
        type: 'text',
        text: `Forked "${res.skill}" (${res.mode}): ${String(res.summary ?? '').slice(0, 140)}`,
      },
    ],
    async execute(input) {
      const skill = await service.get(input.skill)
      if (!skill) {
        return { ok: false, mode: 'not_found', skill: input.skill, readOnly: true, summary: `Skill "${input.skill}" not found.` }
      }
      service.recordUsage(input.skill, 'invoke')
      return await runForkedGraftSkill(ctx, skill, input)
    },
  })

  return [graftSearch, graftReadSection, graftInspect, graftRunScript, graftRunForked]
}

/**
 * Cordis 4.3 / DSH 0.4.1-alpha.1 plugin entry point.
 * @param {any} ctx
 * @param {{ entries?: any[], lockfilePath?: string | null | false, telemetryPath?: string | null | false, storeRoot?: string, dshHome?: string, autoHydrate?: boolean, projectionStateSchema?: unknown, volatileConfig?: Record<string, unknown> }} [config]
 */
export function apply(ctx, config = {}) {
  const vConfig = createVolatileConfig(config.volatileConfig)
  const sessionDenyMaps = new Map()
  const sessionTouchedFiles = new WeakMap()
  const sessionActiveSkills = new WeakMap()
  const MAX_TRACKED_FILES_PER_SESSION = 64
  const MAX_TRACKED_SESSIONS = 128
  let entries = Array.isArray(config.entries) ? [...config.entries] : []
  const effectiveLockfilePath =
    config.lockfilePath === null || config.lockfilePath === false
      ? null
      : typeof config.lockfilePath === 'string' && config.lockfilePath.trim()
        ? config.lockfilePath.trim()
        : Array.isArray(config.entries) && !config.dshHome
          ? null
          : resolveDefaultHomeLockfile(config.dshHome)
  const effectiveTelemetryPath =
    config.telemetryPath === null || config.telemetryPath === false
      ? null
      : typeof config.telemetryPath === 'string' && config.telemetryPath.trim()
        ? config.telemetryPath.trim()
        : effectiveLockfilePath
          ? path.join(path.dirname(effectiveLockfilePath), 'telemetry.json')
          : null
  const telemetry = createSkillTelemetry({ persistencePath: effectiveTelemetryPath })

  // Direct-config entries bypass admission; reuse the Layer 1 security audit and realpath
  // containment before they can be listed, read, or executed. Only error-level findings block;
  // configured trustTier values (from config, lockfile, or explicit user promotions) are
  // preserved so hydration and /graft trust never get downgraded by a re-audit.
  const ENTRY_AUDIT_TTL_MS = 3000
  const entryAuditCache = new Map()
  // Audit failures are remembered for the current gate decision but never served from the
  // success cache, so a repaired entry can recover on the next list() without waiting for TTL.
  const entryAuditFailures = new Map()

  function entryAuditKey(entry) {
    return `${entry.name}\u0000${entry.skillDir}\u0000${entry.entryFile || 'SKILL.md'}\u0000${entry.sourceType || ''}`
  }

  function clearEntryAuditCache() {
    entryAuditCache.clear()
    entryAuditFailures.clear()
  }

  async function runConfiguredEntryAudit(entry) {
    try {
      await resolveSkillEntryFile(entry.skillDir, entry.entryFile || 'SKILL.md')
    } catch (e) {
      return {
        ok: false,
        code: e?.code === 'ENTRY_PATH_ESCAPE' ? 'ENTRY_PATH_ESCAPE' : 'LOAD_ERROR',
        message: e instanceof Error ? e.message : String(e),
        findings: [],
      }
    }
    try {
      const audit = await auditSkillDirectory(entry.skillDir, { sourceType: entry.sourceType })
      if (!audit.ok) {
        const errors = audit.findings.filter((f) => f.severity === 'error')
        return {
          ok: false,
          code: 'SECURITY_BLOCKED',
          message: `Direct-config skill "${entry.name}" failed the security audit: ${errors.map((f) => f.ruleId ?? f.rule).join(', ') || 'blocked'}`,
          findings: audit.findings,
          recommendedTier: audit.recommendedTier,
          securityGrade: audit.securityGrade,
        }
      }
      return {
        ok: true,
        findings: audit.findings,
        recommendedTier: audit.recommendedTier,
        securityGrade: audit.securityGrade,
      }
    } catch (e) {
      return {
        ok: false,
        code: 'LOAD_ERROR',
        message: e instanceof Error ? e.message : String(e),
        findings: [],
      }
    }
  }

  function getEntryAuditRecord(entry) {
    const key = entryAuditKey(entry)
    const now = Date.now()
    const cached = entryAuditCache.get(key)
    if (cached) {
      if (cached.pending) return cached
      if (now - cached.at < ENTRY_AUDIT_TTL_MS) return cached
    }
    const record = { at: now, pending: true, promise: null, result: null }
    record.promise = runConfiguredEntryAudit(entry).then((result) => {
      record.pending = false
      record.at = Date.now()
      record.result = result
      if (result.ok === false) {
        entryAuditFailures.set(key, result)
        entryAuditCache.delete(key)
      } else {
        entryAuditFailures.delete(key)
      }
      return result
    })
    entryAuditCache.set(key, record)
    return record
  }

  async function auditConfiguredEntry(entry) {
    const record = getEntryAuditRecord(entry)
    const result = record.pending ? await record.promise : record.result
    return result
  }

  function peekConfiguredEntryAudit(entry) {
    const key = entryAuditKey(entry)
    const failure = entryAuditFailures.get(key)
    if (failure) return failure
    const cached = entryAuditCache.get(key)
    if (!cached || cached.pending) return null
    if (Date.now() - cached.at >= ENTRY_AUDIT_TTL_MS) return null
    return cached.result
  }

  const resolveProjectDir = () =>
    typeof config.projectDir === 'string' && config.projectDir.trim()
      ? config.projectDir.trim()
      : (getWorkingDirectory(ctx) ?? process.cwd())

  function getOrCreateScopeDenyMap(scopeKey = GLOBAL_GUARD_SCOPE) {
    const key = scopeKey || GLOBAL_GUARD_SCOPE
    let scopeMap = sessionDenyMaps.get(key)
    if (scopeMap) {
      if (key !== GLOBAL_GUARD_SCOPE) {
        sessionDenyMaps.delete(key)
        sessionDenyMaps.set(key, scopeMap)
      }
      return scopeMap
    }
    scopeMap = new Map()
    sessionDenyMaps.set(key, scopeMap)
    if (key !== GLOBAL_GUARD_SCOPE) {
      for (const existingKey of sessionDenyMaps.keys()) {
        if (sessionDenyMaps.size <= MAX_TRACKED_SESSIONS + 1) break
        if (existingKey !== GLOBAL_GUARD_SCOPE) sessionDenyMaps.delete(existingKey)
      }
    }
    return scopeMap
  }

  function resolveDenyMapForExecution(execOrSessionKey) {
    const sessionKey =
      typeof execOrSessionKey === 'string'
        ? execOrSessionKey
        : extractSessionKey(execOrSessionKey)
    const globalMap = sessionDenyMaps.get(GLOBAL_GUARD_SCOPE)
    const sessionMap = sessionKey ? sessionDenyMaps.get(sessionKey) : null
    if (!sessionMap || sessionMap.size === 0) return globalMap ?? new Map()
    if (!globalMap || globalMap.size === 0) return sessionMap
    const merged = new Map(globalMap)
    for (const [skillName, toolsList] of sessionMap.entries()) {
      merged.set(skillName, toolsList)
    }
    return merged
  }

  function trackActiveSkillInSession(session, skillName, readSectionId = null) {
    if (!session || typeof session !== 'object' || !skillName) return
    let activeMap = sessionActiveSkills.get(session)
    if (!activeMap) {
      activeMap = new Map()
      sessionActiveSkills.set(session, activeMap)
    }
    let rec = activeMap.get(skillName)
    if (!rec) {
      rec = { readSections: new Set() }
      activeMap.set(skillName, rec)
    }
    if (readSectionId) rec.readSections.add(readSectionId)
  }

  function observeToolExecution(exec) {
    const session = exec?.agent?.session ?? exec?.session
    const args = exec?.arguments ?? exec?.input ?? exec?.params
    const toolName = String(exec?.name ?? exec?.toolName ?? '').toLowerCase()
    const sessionKey = extractSessionKey(exec)

    if (toolName === 'skill' && typeof args?.name === 'string' && args.name.trim()) {
      const targetName = args.name.trim()
      const foreignDisallowed = provider.getDisallowedTools(targetName)
      if (foreignDisallowed.length > 0 && sessionKey) {
        const mapped = mapDisallowedToolsToDsh(foreignDisallowed)
        if (mapped.length > 0) getOrCreateScopeDenyMap(sessionKey).set(targetName, mapped)
      }
      if (session && typeof session === 'object' && effectiveEntries().some((e) => e.name === targetName)) {
        trackActiveSkillInSession(session, targetName)
      }
    }

    if (toolName === 'graft_read_section' && typeof args?.name === 'string' && typeof args?.sectionId === 'string') {
      trackActiveSkillInSession(session, args.name.trim(), args.sectionId.trim())
    }

    if (!session || typeof session !== 'object' || !args || typeof args !== 'object') return
    const candidates = []
    for (const field of ['path', 'file_path', 'filePath', 'target', 'target_file', 'filename']) {
      if (typeof args[field] === 'string' && args[field].trim()) {
        candidates.push(args[field].trim())
      }
    }
    if (Array.isArray(args.paths)) {
      for (const p of args.paths) {
        if (typeof p === 'string' && p.trim()) candidates.push(p.trim())
      }
    }
    if (candidates.length === 0) return
    const projectDir = resolveProjectDir()
    let set = sessionTouchedFiles.get(session)
    if (!set) {
      set = new Set()
      sessionTouchedFiles.set(session, set)
    }
    for (const rawPath of candidates) {
      const filePath = normalizePathForGlob(rawPath, projectDir)
      if (!filePath) continue
      set.delete(filePath)
      set.add(filePath)
      if (set.size > MAX_TRACKED_FILES_PER_SESSION) {
        const oldest = set.values().next().value
        set.delete(oldest)
      }
    }
  }

  function getActiveSkillsForSession(assemble) {
    const session = assemble?.agent?.session ?? assemble?.session
    if (!session || typeof session !== 'object') return []
    const activeMap = sessionActiveSkills.get(session)
    if (!activeMap || activeMap.size === 0) return []
    const sessionKey = extractSessionKey(assemble)
    const denyMap = resolveDenyMapForExecution(sessionKey)
    const result = []
    for (const [skillName, state] of activeMap.entries()) {
      const allSections = provider.getSectionIdsSync(skillName)
      const unreadSections = allSections.filter((id) => !state.readSections.has(id))
      result.push({
        name: skillName,
        disallowedTools: denyMap.get(skillName) ?? [],
        unreadSections,
      })
    }
    return result
  }

  function effectiveEntries() {
    const cfg = vConfig.get()
    const disabled = new Set(cfg.disabledSkills)
    return entries
      .filter((e) => !disabled.has(e.name))
      .map((e) => ({
        ...e,
        trustTier: cfg.trustOverrides[e.name] ?? e.trustTier,
      }))
  }

  function syncDenyForSkillRecord(record, scopeKey = GLOBAL_GUARD_SCOPE) {
    const foreignTools = record?.metadata?.disallowedTools ?? []
    const mapped = mapDisallowedToolsToDsh(foreignTools)
    const scopeMap = getOrCreateScopeDenyMap(scopeKey)
    if (mapped.length === 0) scopeMap.delete(record.name)
    else scopeMap.set(record.name, mapped)
  }

  const provider = createGraftSkillProvider({
    ctx,
    getEntries: effectiveEntries,
    onActivate(record, options) {
      const scopeKey = extractSessionKey(options) ?? GLOBAL_GUARD_SCOPE
      syncDenyForSkillRecord(record, scopeKey)
      const session = options?.agent?.session ?? options?.session
      if (session && typeof session === 'object') {
        trackActiveSkillInSession(session, record.name)
      }
    },
    getReservedNames: () => {
      const reserved = new Set()
      const skillsSvc = typeof ctx?.get === 'function' ? ctx.get('skills') : ctx?.skills
      if (typeof skillsSvc?.list === 'function') {
        try {
          const listed = skillsSvc.list()
          if (Array.isArray(listed)) {
            for (const s of listed) {
              if (s?.metadata?.provider !== 'perrylink-skill-graft' && s?.provider !== 'perrylink-skill-graft' && s?.name) {
                reserved.add(s.name)
              }
            }
          }
        } catch {
          // Ignore host listing errors during startup
        }
      }
      return reserved
    },
    projectDir: () => resolveProjectDir(),
    auditEntry: (entry) => auditConfiguredEntry(entry),
  })

  const service = {
    config: vConfig,
    telemetry,
    lockfilePath: effectiveLockfilePath,
    list: (opts) => provider.list(opts),
    listPassiveRules: () => provider.listPassiveRules(),
    getPassiveRulesSync: () => provider.getPassiveRulesSync(),
    get: (candidateOrName, opts) => provider.get(candidateOrName, opts),
    getEntry: (skillName) => {
      const entry = effectiveEntries().find((e) => e.name === skillName)
      if (!entry) return null
      const audit = peekConfiguredEntryAudit(entry)
      if (!audit) return { ...entry }
      if (audit.ok === false) {
        return {
          ...entry,
          auditBlocked: true,
          auditFindings: Array.isArray(audit.findings) ? audit.findings : [],
        }
      }
      return { ...entry }
    },
    ensureEntryAudited: async (skillName) => {
      const entry = effectiveEntries().find((e) => e.name === skillName)
      if (!entry) return null
      return await auditConfiguredEntry(entry)
    },
    readSection: (skillName, sectionId) => provider.readSection(skillName, sectionId),
    readReference: (skillName, refPath) => provider.readReference(skillName, refPath),
    getSectionIdsSync: (skillName) => provider.getSectionIdsSync(skillName),
    recordSectionRead: (execCtx, skillName, sectionId) => {
      const session = execCtx?.agent?.session ?? execCtx?.session
      if (session && typeof session === 'object') trackActiveSkillInSession(session, skillName, sectionId)
    },
    getDiagnostics: () => provider.getDiagnostics(),
    auditDirectory: (dir, opts) => auditSkillDirectory(dir, opts),
    recordUsage: (skillName, kind) => telemetry.record(skillName, kind),
    async hydrateFromLock(lockfilePath = effectiveLockfilePath) {
      if (!lockfilePath) return ok({ hydrated: 0 })
      const loaded = await loadEntriesFromLockfile(lockfilePath)
      const byName = new Map(entries.map((e) => [e.name, e]))
      for (const item of loaded) {
        if (!byName.has(item.name)) {
          byName.set(item.name, item)
        }
      }
      entries = [...byName.values()]
      clearEntryAuditCache()
      await provider.list().catch(() => {})
      provider.scheduleInvalidate()
      return ok({ hydrated: loaded.length, total: entries.length })
    },
    async add(rawSpec, opts = {}) {
      const subprocess = typeof ctx?.get === 'function' ? ctx.get('subprocess') : ctx?.subprocess
      const combined = combineAbortSignals([ctx?.fiber?.signal, opts.signal])
      let res
      try {
        res = await importFromSource(rawSpec, {
          storeRoot: config.storeRoot,
          lockfilePath: effectiveLockfilePath ?? undefined,
          dshHome: config.dshHome,
          subprocess,
          ...opts,
          signal: combined.signal,
        })
      } finally {
        combined.dispose()
      }
      if (res.ok && Array.isArray(res.admitted)) {
        for (const item of res.admitted) {
          const rec = item.record
          entries = [
            ...entries.filter((e) => e.name !== item.name),
            {
              name: item.name,
              source: rec.source,
              sourceType: rec.sourceType,
              skillDir: rec.skillDir,
              entryFile: rec.entryFile,
              trustTier: rec.trustTier,
              archetype: rec.archetype,
              hasScripts: rec.hasScripts,
              hasMcp: rec.hasMcp,
              approvedScripts: { ...(rec.approvedScripts ?? {}) },
              credentialRefs: [...(rec.credentialRefs ?? [])],
              graduatedBundle: rec.graduatedBundle ?? null,
            },
          ]
        }
        clearEntryAuditCache()
        await provider.list().catch(() => {})
        provider.scheduleInvalidate()
      }
      return res
    },
    async importMcpSkill(uri, opts = {}) {
      const mcpClient = opts.mcpClient ?? config.mcpClient ?? (typeof ctx?.get === 'function' ? ctx.get('mcp') : ctx?.mcp)
      if (!mcpClient) {
        return err('MCP_CLIENT_UNAVAILABLE', 'No MCP client configured on ctx.mcp or options.mcpClient.')
      }
      const res = await materializeMcpSkillToStore(mcpClient, uri, {
        storeRoot: config.storeRoot,
        lockfilePath: effectiveLockfilePath ?? undefined,
        dshHome: config.dshHome,
        ...opts,
      })
      if (res.ok && Array.isArray(res.admitted)) {
        for (const item of res.admitted) {
          const rec = item.record
          entries = [
            ...entries.filter((e) => e.name !== item.name),
            {
              name: item.name,
              source: rec.source,
              sourceType: rec.sourceType,
              skillDir: rec.skillDir,
              entryFile: rec.entryFile,
              trustTier: rec.trustTier,
              archetype: rec.archetype,
              hasScripts: rec.hasScripts,
              hasMcp: rec.hasMcp,
              approvedScripts: { ...(rec.approvedScripts ?? {}) },
              credentialRefs: [...(rec.credentialRefs ?? [])],
              graduatedBundle: rec.graduatedBundle ?? null,
            },
          ]
        }
        clearEntryAuditCache()
        await provider.list().catch(() => {})
        provider.scheduleInvalidate()
      }
      return res
    },
    async setTrustTier(skillName, tier) {
      vConfig.setTrustTier(skillName, tier)
      const target = entries.find((e) => e.name === skillName)
      if (target) target.trustTier = tier
      if (effectiveLockfilePath) {
        await updateLockfileEntry(effectiveLockfilePath, skillName, { trustTier: tier })
      }
      provider.scheduleInvalidate()
    },
    async recordScriptApproval(skillName, canonicalRel, fileSha256) {
      const target = entries.find((e) => e.name === skillName)
      if (target) {
        target.approvedScripts = { ...(target.approvedScripts ?? {}), [canonicalRel]: fileSha256 }
      }
      if (effectiveLockfilePath && target) {
        await updateLockfileEntry(effectiveLockfilePath, skillName, { approvedScripts: target.approvedScripts })
      }
    },
    setActiveSkillDenyList(skillName, foreignTools, sessionKey = GLOBAL_GUARD_SCOPE) {
      const mapped = mapDisallowedToolsToDsh(foreignTools)
      const scopeMap = getOrCreateScopeDenyMap(sessionKey)
      if (mapped.length === 0) scopeMap.delete(skillName)
      else scopeMap.set(skillName, mapped)
    },
    deactivateGuard(skillName, sessionKey) {
      let count = 0
      if (sessionKey) {
        const scopeMap = sessionDenyMaps.get(sessionKey)
        if (!scopeMap) return 0
        if (skillName) {
          if (scopeMap.delete(skillName)) count++
        } else {
          count = scopeMap.size
          scopeMap.clear()
        }
        if (scopeMap.size === 0) sessionDenyMaps.delete(sessionKey)
        return count
      }
      for (const [key, scopeMap] of sessionDenyMaps.entries()) {
        if (skillName) {
          if (scopeMap.delete(skillName)) count++
          if (scopeMap.size === 0) sessionDenyMaps.delete(key)
        } else {
          count += scopeMap.size
          sessionDenyMaps.delete(key)
        }
      }
      return count
    },
    deactivate(skillName, sessionKey) {
      return service.deactivateGuard(skillName, sessionKey)
    },
    async syncSessionGuardFromProjection(projectionState, sessionKey = GLOBAL_GUARD_SCOPE) {
      const scopeMap = getOrCreateScopeDenyMap(sessionKey)
      scopeMap.clear()
      const activeNames = Array.isArray(projectionState?.activeSkills) ? projectionState.activeSkills : []
      if (activeNames.length === 0) return
      const all = await provider.list()
      const byName = new Map(all.map((s) => [s.name, s]))
      for (const skillName of activeNames) {
        const rec = byName.get(skillName)
        if (rec) syncDenyForSkillRecord(rec, sessionKey)
      }
    },
    async info(skillName) {
      const entry = effectiveEntries().find((e) => e.name === skillName)
      if (!entry) return err('NOT_FOUND', `Skill "${skillName}" not registered`)
      const catalog = await provider.list()
      const rec = catalog.find((s) => s.name === skillName)
      const diagnostics = provider.getDiagnostics()
      const diag = diagnostics?.[skillName]
        ? { skill: skillName, ...diagnostics[skillName] }
        : null
      return ok({
        name: entry.name,
        source: entry.source ?? '',
        sourceType: entry.sourceType ?? 'local',
        skillDir: entry.skillDir,
        trustTier: rec?.metadata?.trustTier ?? entry.trustTier,
        archetype: rec?.metadata?.archetype ?? entry.archetype ?? 'general',
        chunked: Boolean(rec?.metadata?.chunked),
        totalChars: Number(rec?.metadata?.totalChars ?? 0),
        disallowedTools: rec?.metadata?.disallowedTools ?? [],
        approvedScripts: entry.approvedScripts ?? {},
        droppedFields: rec?.metadata?.droppedFields ?? [],
        droppedFieldDetails: rec?.metadata?.droppedFieldDetails ?? [],
        runtimeLint: rec?.metadata?.runtimeLint ?? null,
        telemetry: telemetry.statsFor(skillName),
        diagnostic: diag,
      })
    },
    async update(skillName) {
      const targets = skillName ? entries.filter((e) => e.name === skillName) : [...entries]
      if (targets.length === 0) {
        return err('NOT_FOUND', skillName ? `Skill "${skillName}" not registered` : 'No grafted skills registered')
      }
      const updated = []
      const failed = []
      for (const entry of targets) {
        const spec = entry.source || (entry.skillDir ? `local:${entry.skillDir}` : '')
        if (!spec) {
          failed.push(entry.name)
          continue
        }
        const res = await service.add(spec)
        if (res.ok) updated.push(entry.name)
        else failed.push(entry.name)
      }
      return ok({ updated, failed })
    },
    registerEntry(entry) {
      entries = [...entries.filter((e) => e.name !== entry.name), entry]
      clearEntryAuditCache()
      provider.scheduleInvalidate()
      return ok({ name: entry.name })
    },
    async removeEntry(skillName, options = {}) {
      const prevLen = entries.length
      entries = entries.filter((e) => e.name !== skillName)
      clearEntryAuditCache()
      service.deactivateGuard(skillName)
      if (effectiveLockfilePath) {
        await removeSkillFromLock(skillName, effectiveLockfilePath, options)
      }
      if (entries.length === prevLen) return err('NOT_FOUND', `Skill ${skillName} not found`)
      provider.scheduleInvalidate()
      return ok({ removed: skillName })
    },
    async gc(opts = {}) {
      return gcOrphanStoreDirs({
        storeRoot: config.storeRoot,
        lockfilePath: effectiveLockfilePath,
        dshHome: config.dshHome,
        activeEntries: entries,
        dryRun: Boolean(opts?.dryRun),
      })
    },
    async graduate(skillName, outputDir, opts = {}) {
      const entry = effectiveEntries().find((e) => e.name === skillName)
      if (!entry) return err('NOT_FOUND', `Skill "${skillName}" not registered`)
      const audit = await auditConfiguredEntry(entry)
      if (audit && audit.ok === false) {
        return err('SECURITY_BLOCKED', `Skill "${skillName}" failed the security audit: ${audit.message || audit.code}`)
      }
      const maskGrafted = Boolean(opts?.maskGrafted)
      const res = await graduateSkillToNativeBundle({
        skillName,
        skillDir: entry.skillDir,
        outputDir,
        lockfilePath: effectiveLockfilePath ?? undefined,
        maskGrafted,
      })
      const rawEntry = entries.find((e) => e.name === skillName)
      if (rawEntry && res.masked) rawEntry.graduatedBundle = res.packageName
      provider.scheduleInvalidate()
      return res
    },
    async saveLock(lockfilePath = effectiveLockfilePath) {
      if (!lockfilePath) return err('NO_LOCKFILE_PATH', 'lockfilePath is not configured')
      const current = await readLockfile(lockfilePath)
      await writeLockfile(lockfilePath, current)
      return ok({ lockfilePath: path.resolve(lockfilePath) })
    },
  }

  // Core lifecycle, volatile config subscription, and Cordis service publication.
  // LIFO teardown withdraws `ctx.provide` first so consumer cleanups still see live internals.
  registerSafeEffect(
    ctx,
    () => {
      const unsub = vConfig.subscribe(() => provider.scheduleInvalidate())

      if (effectiveLockfilePath && config.autoHydrate !== false) {
        Promise.resolve()
          .then(async () => {
            if (!isFiberLive(ctx)) return
            await service.hydrateFromLock(effectiveLockfilePath)
          })
          .catch(() => {
            // Isolate startup hydration errors
          })
      }

      if (effectiveTelemetryPath) {
        Promise.resolve()
          .then(async () => {
            if (!isFiberLive(ctx)) return
            await telemetry.load()
          })
          .catch(() => {
            // Isolate telemetry load errors
          })
      }

      const disposeProvide = provideServiceCompat(ctx, 'perrylinkSkillGraft', service)

      return () => {
        try {
          if (typeof disposeProvide === 'function') disposeProvide()
        } catch {
          // Isolate provide teardown errors
        }
        unsub()
        telemetry.dispose()
        provider.dispose()
      }
    },
    'skill-graft:core',
  )

  // Optional host services mounted lazily via Cordis 4.3 ctx.inject([name], ...)
  withOptionalService(ctx, 'skills', (skills) => {
    if (typeof skills.registerProvider !== 'function') return
    return skills.registerProvider((control) => provider.bindControl(control))
  })

  withOptionalService(ctx, 'tools', (tools, ctx) => {
    const disposers = []
    const guard = createSkillToolGuard(tools, resolveDenyMapForExecution, {
      onObserve: observeToolExecution,
    })
    disposers.push(() => guard.dispose())

    if (typeof tools.register === 'function') {
      for (const tool of buildGraftTools(service, ctx)) {
        const d = typeof ctx?.tools?.register === 'function' ? ctx.tools.register(tool) : tools.register(tool)
        if (typeof d === 'function') disposers.push(d)
      }
    }

    return () => {
      for (const d of disposers) {
        try {
          d()
        } catch {
          // Isolate cleanup errors
        }
      }
    }
  })

  withOptionalService(ctx, 'commands', (commands) => {
    if (typeof commands.register !== 'function') return
    return commands.register({
      name: 'graft',
      description: 'Manage grafted external skills (add, list, info, update, deactivate, audit, trust, remove, graduate).',
      // DSH 0.4.1-alpha.1: an argued slash line is only admitted when the
      // command declares an input hint; otherwise the client treats
      // `/graft add ...` as a plain model message.
      input: {
        hint: '<add <spec> | list | info <name> | update [name] | deactivate [name] | audit <dir> | trust <name> <tier> | remove <name> | graduate <name> <outDir> [--mask]>',
      },
      handler: async (invocation) => {
        try {
          const rawArgs =
            typeof invocation === 'string'
              ? invocation
              : (invocation?.rawInput ?? invocation?.args ?? invocation?.rawArgs ?? invocation?.input ?? '')
          const text = await handleGraftCommand(service, rawArgs)
          const isError = typeof text === 'string' && (text.startsWith('Error:') || text.startsWith('Add failed'))
          return { kind: isError ? 'error' : 'success', text: String(text ?? '') }
        } catch (e) {
          return { kind: 'error', text: `graft failed: ${e instanceof Error ? e.message : String(e)}` }
        }
      },
    })
  })

  withOptionalService(ctx, 'systemPrompt', (systemPrompt, ctx) => {
    const promptAdapter = {
      context(spec) {
        return typeof ctx?.systemPrompt?.context === 'function'
          ? ctx.systemPrompt.context(spec)
          : systemPrompt.context(spec)
      },
    }
    return registerPassiveRuleHook(promptAdapter, () => provider.getPassiveRulesSync(), {
      getProjectDir: () => resolveProjectDir(),
      getActiveSkillsForSession,
      getSessionTouchedFiles(assemble) {
        const session = assemble?.agent?.session ?? assemble?.session
        if (!session || typeof session !== 'object') return []
        const set = sessionTouchedFiles.get(session)
        return set ? [...set] : []
      },
    })
  })

  withOptionalService(ctx, 'sessionProjections', (sessionProjections) => {
    if (typeof sessionProjections.register !== 'function') return
    if (!config.projectionStateSchema) return
    try {
      const proj = createGraftSessionProjection({ stateSchema: config.projectionStateSchema })
      if (proj.stateSchema) {
        return sessionProjections.register(proj)
      }
    } catch {
      // Zero-dep projection stays available in-memory without failing host activation
    }
  })

  return service
}

export {
  provideServiceCompat,
  combineAbortSignals,
  isAbortCancellation,
  toErrorMessage,
  graftConfigSchema,
  computeSkillFolderHash,
  readLockfile,
  writeLockfile,
  writeFileAtomic,
  resolveDefaultHomeLockfile,
  admitSkillToStore,
  loadEntriesFromLockfile,
  updateLockfileEntry,
  removeSkillFromLock,
  gcOrphanStoreDirs,
  buildGitEnv,
  auditSkillDirectory,
  createGraftSkillProvider,
  selectPassiveRulesForFiles,
  formatPassiveRulesContext,
  formatActiveSkillsAnchor,
  normalizePathForGlob,
  registerPassiveRuleHook,
  GLOBAL_GUARD_SCOPE,
  extractSessionKey,
  createSkillToolGuard,
  createGraftSessionProjection,
  mapDisallowedToolsToDsh,
  rankSkillsBm25,
  runGraftedScript,
  runForkedGraftSkill,
  createSkillTelemetry,
  graduateSkillToNativeBundle,
  handleGraftCommand,
  tokenizeCommandArgs,
  discoverNestedSkills,
  discoverCursorRules,
  discoverTraeRules,
  discoverWindsurfRules,
  inspectClaudePluginBundle,
  parseGeminiExtensionManifest,
  parsePiPackageManifest,
  deduplicateRulesSemantically,
  SOURCE_PRIORITY,
  SOURCE_PRIORITY_ALIASES,
  sourcePriorityFor,
  scanLocalAgentRoots,
  isMcpSkillResource,
  discoverMcpSkills,
  fetchMcpSkillDocument,
  materializeMcpSkillToStore,
  DROPPED_FIELD_SEVERITY,
  DROPPED_FIELD_HINTS,
  lintSkillRuntimeCompatibility,
  parseSourceSpecifier,
  importFromGitHub,
  importFromSkillsSh,
  importFromClawHub,
  importFromSource,
}
