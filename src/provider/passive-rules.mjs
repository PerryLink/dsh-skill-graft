/**
 * @module dsh-skill-graft/provider/passive-rules
 * LEV-6 conditional passive rule router for Cursor `.cursor/rules/*.mdc` files.
 * Splits static `alwaysApply` rules (low order, KV-cache stable) from dynamic `globs` rules
 * (high order, tail slot) and optionally emits a compact compaction-resilient active-skill anchor.
 */

export const PASSIVE_RULES_CONTEXT_NAME = 'perrylink-skill-graft:passive-rules'
export const PASSIVE_RULES_CONTEXT_ORDER = 130
export const PASSIVE_RULES_DYNAMIC_CONTEXT_NAME = 'perrylink-skill-graft:passive-rules-dynamic'
export const PASSIVE_RULES_DYNAMIC_CONTEXT_ORDER = 260
export const ACTIVE_SKILLS_ANCHOR_CONTEXT_NAME = 'perrylink-skill-graft:active-skills'
export const ACTIVE_SKILLS_ANCHOR_CONTEXT_ORDER = 265

const GLOBSTAR_SLASH = '__GRAFT_GLOBSTAR_SLASH__'
const GLOBSTAR = '__GRAFT_GLOBSTAR__'

function globToRegex(glob) {
  const escaped = String(glob ?? '')
    .replace(/\\/g, '/')
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, GLOBSTAR_SLASH)
    .replace(/\*\*/g, GLOBSTAR)
    .replace(/\?/g, '[^/]')
    .replace(/\*/g, '[^/]*')
    .replaceAll(GLOBSTAR_SLASH, '(?:.+/)?')
    .replaceAll(GLOBSTAR, '.*')
  return new RegExp(`^${escaped}$`, 'i')
}

function toPosixPath(value) {
  return String(value ?? '').trim().replace(/\\/g, '/')
}

export function normalizePathForGlob(filePath, projectDir) {
  let raw = toPosixPath(filePath)
  if (!raw) return ''
  let base = toPosixPath(projectDir)
  if (base.length > 1) base = base.replace(/\/+$/, '')
  if (base) {
    // Relativize against projectDir without relying on host OS path semantics,
    // so Windows drive paths behave identically on POSIX hosts (and vice versa).
    const foldCase =
      /^[a-zA-Z]:\//.test(raw) ||
      /^[a-zA-Z]:\//.test(base) ||
      raw.startsWith('//') ||
      base.startsWith('//')
    const rawCmp = foldCase ? raw.toLowerCase() : raw
    const baseCmp = foldCase ? base.toLowerCase() : base
    const prefix = base.endsWith('/') ? base : base + '/'
    const prefixCmp = foldCase ? prefix.toLowerCase() : prefix
    if (rawCmp.startsWith(prefixCmp)) {
      raw = raw.slice(prefix.length)
    }
  }
  return raw.replace(/^\.\//, '')
}

export function matchGlob(globPattern, relPath, projectDir) {
  const norm = normalizePathForGlob(relPath, projectDir)
  if (!norm) return false
  return globToRegex(globPattern).test(norm)
}

/**
 * Filter passive `.mdc` rules applicable to the current set of touched workspace files.
 * Deterministic ordering preserves byte-stable prompt segments.
 *
 * @param {Array<{ name: string, globs: string[], alwaysApply: boolean, body: string }>} rules
 * @param {string[]} touchedFiles
 * @param {{ mode?: 'all' | 'static' | 'dynamic', projectDir?: string }} [options]
 */
export function selectPassiveRulesForFiles(rules, touchedFiles = [], options = {}) {
  const mode = options.mode || 'all'
  const projectDir = options.projectDir
  const matched = []
  for (const rule of rules ?? []) {
    if (rule.alwaysApply) {
      if (mode === 'all' || mode === 'static') matched.push(rule)
      continue
    }
    if (mode === 'static') continue
    if (Array.isArray(rule.globs) && rule.globs.length > 0) {
      const hit = touchedFiles.some((f) => rule.globs.some((g) => matchGlob(g, f, projectDir)))
      if (hit) matched.push(rule)
    }
  }
  matched.sort((a, b) => a.name.localeCompare(b.name))
  return matched
}

/**
 * Format matched passive `.mdc` rules into a deterministic, byte-stable context block.
 * Returns empty string when no rules match so KV-cache prefix stays untouched.
 *
 * @param {Array<{ name: string, body: string }>} matchedRules
 */
export function formatPassiveRulesContext(matchedRules) {
  if (!Array.isArray(matchedRules) || matchedRules.length === 0) return ''
  const blocks = matchedRules.map((r) => `### Rule: ${r.name}\n${String(r.body ?? '').trim()}`)
  return `<grafted_project_rules>\n${blocks.join('\n\n')}\n</grafted_project_rules>`
}

/**
 * Format a compact compaction-resilient active-skill anchor for the current session.
 * Returns empty string when no grafted skills are active in this session.
 *
 * @param {Array<{ name: string, disallowedTools?: string[], unreadSections?: string[] }>} activeSkills
 */
export function formatActiveSkillsAnchor(activeSkills) {
  if (!Array.isArray(activeSkills) || activeSkills.length === 0) return ''
  const lines = activeSkills
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => {
      const parts = []
      if (Array.isArray(s.disallowedTools) && s.disallowedTools.length > 0) {
        parts.push(`blocked: ${s.disallowedTools.join(', ')}`)
      }
      if (Array.isArray(s.unreadSections) && s.unreadSections.length > 0) {
        parts.push(`unreadSections: ${s.unreadSections.slice(0, 6).join(', ')}`)
      }
      return parts.length > 0 ? `- ${s.name} (${parts.join('; ')})` : `- ${s.name}`
    })
  return `<active_grafted_skills>\n${lines.join('\n')}\n</active_grafted_skills>`
}

/**
 * Wire passive `.mdc` rules (dual-layer static + dynamic) and optional compaction-resilient
 * active-skill anchors into DSH 0.4.1-alpha.1 `systemPrompt.context({ name, order, interpolate, text })`.
 *
 * @param {any} systemPrompt DSH `systemPrompt` service
 * @param {() => Array<{ name: string, globs: string[], alwaysApply: boolean, body: string }>} getPassiveRulesSync
 * @param {((assemble: any) => string[]) | {
 *   getSessionTouchedFiles?: (assemble: any) => string[],
 *   getProjectDir?: () => string | undefined,
 *   getActiveSkillsForSession?: (assemble: any) => Array<{ name: string, disallowedTools?: string[], unreadSections?: string[] }>,
 *   singleSlot?: boolean,
 * }} [sessionTouchedSource]
 */
export function registerPassiveRuleHook(systemPrompt, getPassiveRulesSync, sessionTouchedSource) {
  if (typeof systemPrompt?.context !== 'function') return () => {}
  const opts =
    typeof sessionTouchedSource === 'function'
      ? { getSessionTouchedFiles: sessionTouchedSource }
      : (sessionTouchedSource ?? {})
  const getSessionTouchedFiles = typeof opts.getSessionTouchedFiles === 'function' ? opts.getSessionTouchedFiles : null
  const getProjectDir = typeof opts.getProjectDir === 'function' ? opts.getProjectDir : null
  const getActiveSkillsForSession =
    typeof opts.getActiveSkillsForSession === 'function' ? opts.getActiveSkillsForSession : null

  function collectTouchedFiles(assemble) {
    const explicitFiles = Array.isArray(assemble?.touchedFiles)
      ? assemble.touchedFiles
      : Array.isArray(assemble?.files)
        ? assemble.files
        : []
    const observedFiles = getSessionTouchedFiles ? getSessionTouchedFiles(assemble) : []
    return observedFiles.length > 0 ? [...new Set([...explicitFiles, ...observedFiles])] : explicitFiles
  }

  const disposers = []

  // Layer 1 (stable prefix, order 130): static `alwaysApply: true` rules
  const dStatic = systemPrompt.context({
    name: PASSIVE_RULES_CONTEXT_NAME,
    order: PASSIVE_RULES_CONTEXT_ORDER,
    interpolate: false,
    text: (assemble) => {
      const projectDir = getProjectDir ? getProjectDir() : undefined
      const rules = getPassiveRulesSync()
      if (opts.singleSlot) {
        return formatPassiveRulesContext(selectPassiveRulesForFiles(rules, collectTouchedFiles(assemble), { mode: 'all', projectDir }))
      }
      return formatPassiveRulesContext(selectPassiveRulesForFiles(rules, [], { mode: 'static', projectDir }))
    },
  })
  if (typeof dStatic === 'function') disposers.push(dStatic)

  if (getActiveSkillsForSession) {
    // Layer 3 (tail slot, order 265): compaction-resilient active grafted skill anchor
    const dActive = systemPrompt.context({
      name: ACTIVE_SKILLS_ANCHOR_CONTEXT_NAME,
      order: ACTIVE_SKILLS_ANCHOR_CONTEXT_ORDER,
      interpolate: false,
      text: (assemble) => formatActiveSkillsAnchor(getActiveSkillsForSession(assemble)),
    })
    if (typeof dActive === 'function') disposers.push(dActive)
  }

  if (!opts.singleSlot) {
    // Layer 2 (tail slot, order 260): dynamic `globs`-matched rules — protects KV prefix cache
    const dDynamic = systemPrompt.context({
      name: PASSIVE_RULES_DYNAMIC_CONTEXT_NAME,
      order: PASSIVE_RULES_DYNAMIC_CONTEXT_ORDER,
      interpolate: false,
      text: (assemble) => {
        const projectDir = getProjectDir ? getProjectDir() : undefined
        const rules = getPassiveRulesSync()
        const matched = selectPassiveRulesForFiles(rules, collectTouchedFiles(assemble), { mode: 'dynamic', projectDir })
        return formatPassiveRulesContext(matched)
      },
    })
    if (typeof dDynamic === 'function') disposers.push(dDynamic)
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
}
