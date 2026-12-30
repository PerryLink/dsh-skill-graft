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
  createDualModeTool,
  ok,
  err,
} from './runtime.mjs'
import { createVolatileConfig } from './config.mjs'
import { computeSkillFolderHash, readLockfile, writeLockfile } from './lockfile/hasher.mjs'
import {
  resolveDefaultHomeLockfile,
  admitSkillToStore,
  loadEntriesFromLockfile,
  updateLockfileEntry,
  removeSkillFromLock,
} from './lockfile/store.mjs'
import { auditSkillDirectory } from './security/rules.mjs'
import { createGraftSkillProvider } from './provider/skill-provider.mjs'
import {
  selectPassiveRulesForFiles,
  formatPassiveRulesContext,
  registerPassiveRuleHook,
} from './provider/passive-rules.mjs'
import { createSkillToolGuard, createGraftSessionProjection, mapDisallowedToolsToDsh } from './guard/tool-guard.mjs'
import { runGraftedScript } from './runner/script-runner.mjs'
import { runForkedGraftSkill } from './fork/fork-runner.mjs'
import { createSkillTelemetry, graduateSkillToNativeBundle } from './graduate/graduator.mjs'
import { handleGraftCommand } from './commands.mjs'
import { discoverNestedSkills, discoverCursorRules, inspectClaudePluginBundle, scanLocalAgentRoots } from './importers/local-agents.mjs'
import {
  parseSourceSpecifier,
  importFromGitHub,
  importFromSkillsSh,
  importFromClawHub,
  importFromSource,
} from './importers/remote.mjs'

export const name = 'perrylink-skill-graft'
// Cordis 4.3 requires a string array; all optional host services mount lazily via ctx.inject([name], ...).
export const inject = []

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
      const q = String(input?.query ?? '').trim().toLowerCase()
      const includeQ = Boolean(input?.includeQuarantined)
      const all = await service.list()
      const items = all
        .filter((s) => includeQ || s.metadata.trustTier !== 'quarantined')
        .filter((s) => !q || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q))
        .map((s) => ({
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
      },
    },
    isConcurrencySafe: () => true,
    render: (_args, res) => [
      {
        type: 'text',
        text: res.ok ? `Section ${res.sectionId}: ${res.title} (${res.chars} chars)` : 'Section or reference not found',
      },
    ],
    async execute(input) {
      service.recordUsage(input.name, 'invoke')
      if (typeof input.referencePath === 'string' && input.referencePath.trim()) {
        const refRes = await service.readReference(input.name, input.referencePath.trim())
        if (!refRes.ok) {
          return { ok: false, name: input.name, sectionId: input.referencePath, title: '', chars: 0, content: '' }
        }
        return refRes
      }
      if (typeof input.sectionId === 'string' && input.sectionId.trim()) {
        const hit = service.readSection(input.name, input.sectionId.trim())
        if (hit) return { ok: true, ...hit }
      }
      return {
        ok: false,
        name: input.name,
        sectionId: String(input.sectionId ?? input.referencePath ?? ''),
        title: '',
        chars: 0,
        content: '',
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
              : `Script failed (${res.code}): ${String(res.stderr ?? '').slice(0, 120)}`,
      },
    ],
    async execute(input, execCtx) {
      const entry = service.getEntry(input.skill)
      if (!entry) {
        return { ok: false, code: 'NOT_FOUND', stdout: '', stderr: `Skill "${input.skill}" not registered.`, exitCode: -1 }
      }
      service.recordUsage(input.skill, 'script')
      return await runGraftedScript(ctx, entry, input, {
        agent: execCtx?.agent,
        signal: execCtx?.signal,
        async onApprove(canonicalRel, fileSha256) {
          await service.recordScriptApproval(input.skill, canonicalRel, fileSha256)
        },
      })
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
 * @param {{ entries?: any[], lockfilePath?: string | null | false, storeRoot?: string, dshHome?: string, autoHydrate?: boolean, volatileConfig?: Record<string, unknown> }} [config]
 */
export function apply(ctx, config = {}) {
  const vConfig = createVolatileConfig(config.volatileConfig)
  const telemetry = createSkillTelemetry()
  const activeDenyMap = new Map()
  let entries = Array.isArray(config.entries) ? [...config.entries] : []
  const effectiveLockfilePath =
    config.lockfilePath === null || config.lockfilePath === false
      ? null
      : typeof config.lockfilePath === 'string' && config.lockfilePath.trim()
        ? config.lockfilePath.trim()
        : Array.isArray(config.entries) && !config.dshHome
          ? null
          : resolveDefaultHomeLockfile(config.dshHome)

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

  function syncDenyForSkillRecord(record) {
    const foreignTools = record?.metadata?.disallowedTools ?? []
    const mapped = mapDisallowedToolsToDsh(foreignTools)
    if (mapped.length === 0) activeDenyMap.delete(record.name)
    else activeDenyMap.set(record.name, mapped)
  }

  const provider = createGraftSkillProvider({
    ctx,
    getEntries: effectiveEntries,
    onActivate(record) {
      syncDenyForSkillRecord(record)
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
    projectDir: () => getWorkingDirectory(ctx) ?? process.cwd(),
  })

  const service = {
    config: vConfig,
    telemetry,
    lockfilePath: effectiveLockfilePath,
    list: (opts) => provider.list(opts),
    listPassiveRules: () => provider.listPassiveRules(),
    getPassiveRulesSync: () => provider.getPassiveRulesSync(),
    get: (candidateOrName, opts) => provider.get(candidateOrName, opts),
    getEntry: (skillName) => effectiveEntries().find((e) => e.name === skillName) ?? null,
    readSection: (skillName, sectionId) => provider.readSection(skillName, sectionId),
    readReference: (skillName, refPath) => provider.readReference(skillName, refPath),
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
      await provider.list().catch(() => {})
      provider.scheduleInvalidate()
      return ok({ hydrated: loaded.length, total: entries.length })
    },
    async add(rawSpec, opts = {}) {
      const res = await importFromSource(rawSpec, {
        storeRoot: config.storeRoot,
        lockfilePath: effectiveLockfilePath ?? undefined,
        dshHome: config.dshHome,
        signal: ctx?.fiber?.signal,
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
    setActiveSkillDenyList(skillName, foreignTools) {
      const mapped = mapDisallowedToolsToDsh(foreignTools)
      if (mapped.length === 0) activeDenyMap.delete(skillName)
      else activeDenyMap.set(skillName, mapped)
    },
    async syncSessionGuardFromProjection(projectionState) {
      activeDenyMap.clear()
      const activeNames = Array.isArray(projectionState?.activeSkills) ? projectionState.activeSkills : []
      if (activeNames.length === 0) return
      const all = await provider.list()
      const byName = new Map(all.map((s) => [s.name, s]))
      for (const skillName of activeNames) {
        const rec = byName.get(skillName)
        if (rec) syncDenyForSkillRecord(rec)
      }
    },
    registerEntry(entry) {
      entries = [...entries.filter((e) => e.name !== entry.name), entry]
      provider.scheduleInvalidate()
      return ok({ name: entry.name })
    },
    async removeEntry(skillName, options = {}) {
      const prevLen = entries.length
      entries = entries.filter((e) => e.name !== skillName)
      activeDenyMap.delete(skillName)
      if (effectiveLockfilePath) {
        await removeSkillFromLock(skillName, effectiveLockfilePath, options)
      }
      if (entries.length === prevLen) return err('NOT_FOUND', `Skill ${skillName} not found`)
      provider.scheduleInvalidate()
      return ok({ removed: skillName })
    },
    async graduate(skillName, outputDir) {
      const entry = effectiveEntries().find((e) => e.name === skillName)
      if (!entry) return err('NOT_FOUND', `Skill "${skillName}" not registered`)
      const res = await graduateSkillToNativeBundle({
        skillName,
        skillDir: entry.skillDir,
        outputDir,
        lockfilePath: effectiveLockfilePath ?? undefined,
      })
      const rawEntry = entries.find((e) => e.name === skillName)
      if (rawEntry) rawEntry.graduatedBundle = res.packageName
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

  // Core lifecycle & volatile config subscription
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

      return () => {
        unsub()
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

  withOptionalService(ctx, 'tools', (tools) => {
    const disposers = []
    const guard = createSkillToolGuard(tools, () => activeDenyMap)
    disposers.push(() => guard.dispose())

    if (typeof tools.register === 'function') {
      for (const tool of buildGraftTools(service, ctx)) {
        const d = tools.register(tool)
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
      description: 'Manage grafted external skills (add, list, audit, trust, remove, graduate).',
      // DSH 0.4.1-alpha.1: an argued slash line is only admitted when the
      // command declares an input hint; otherwise the client treats
      // `/graft add ...` as a plain model message.
      input: { hint: '<add <spec> | list | audit <dir> | trust <name> <tier> | remove <name> | graduate <name> <outDir>>' },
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

  withOptionalService(ctx, 'systemPrompt', (systemPrompt) => {
    return registerPassiveRuleHook(systemPrompt, () => provider.getPassiveRulesSync())
  })

  withOptionalService(ctx, 'sessionProjections', (sessionProjections) => {
    if (typeof sessionProjections.register !== 'function') return
    try {
      const proj = createGraftSessionProjection()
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
  computeSkillFolderHash,
  readLockfile,
  writeLockfile,
  resolveDefaultHomeLockfile,
  admitSkillToStore,
  loadEntriesFromLockfile,
  updateLockfileEntry,
  removeSkillFromLock,
  auditSkillDirectory,
  createGraftSkillProvider,
  selectPassiveRulesForFiles,
  formatPassiveRulesContext,
  registerPassiveRuleHook,
  createSkillToolGuard,
  createGraftSessionProjection,
  mapDisallowedToolsToDsh,
  runGraftedScript,
  runForkedGraftSkill,
  createSkillTelemetry,
  graduateSkillToNativeBundle,
  handleGraftCommand,
  discoverNestedSkills,
  discoverCursorRules,
  inspectClaudePluginBundle,
  scanLocalAgentRoots,
  parseSourceSpecifier,
  importFromGitHub,
  importFromSkillsSh,
  importFromClawHub,
  importFromSource,
}
