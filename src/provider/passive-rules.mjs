/**
 * @module dsh-skill-graft/provider/passive-rules
 * LEV-6 conditional passive rule router for Cursor `.cursor/rules/*.mdc` files.
 * Keeps passive rules out of `ctx.skills` catalog and injects them synchronously
 * via DSH 0.4.1-alpha.1 `systemPrompt.context({ name, order, text })`.
 */

export const PASSIVE_RULES_CONTEXT_NAME = 'perrylink-skill-graft:passive-rules'
export const PASSIVE_RULES_CONTEXT_ORDER = 130

function globToRegex(glob) {
  const escaped = String(glob ?? '')
    .replace(/\\/g, '/')
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\?/g, '[^/]')
    .replace(/\*\*\//g, '(?:.+/)?')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*')
  return new RegExp(`^${escaped}$`, 'i')
}

export function matchGlob(globPattern, relPath) {
  const norm = String(relPath ?? '').replace(/\\/g, '/').replace(/^\.\//, '')
  return globToRegex(globPattern).test(norm)
}

/**
 * Filter passive `.mdc` rules applicable to the current set of touched workspace files.
 * Deterministic ordering preserves byte-stable prompt segments.
 *
 * @param {Array<{ name: string, globs: string[], alwaysApply: boolean, body: string }>} rules
 * @param {string[]} touchedFiles
 */
export function selectPassiveRulesForFiles(rules, touchedFiles = []) {
  const matched = []
  for (const rule of rules ?? []) {
    if (rule.alwaysApply) {
      matched.push(rule)
      continue
    }
    if (Array.isArray(rule.globs) && rule.globs.length > 0) {
      const hit = touchedFiles.some((f) => rule.globs.some((g) => matchGlob(g, f)))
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
 * Wire passive `.mdc` rules into DSH 0.4.1-alpha.1 `systemPrompt.context({ name, order, text })`.
 * `text(assemble)` is strictly synchronous per DSH host contract.
 *
 * @param {any} systemPrompt DSH `systemPrompt` service
 * @param {() => Array<{ name: string, globs: string[], alwaysApply: boolean, body: string }>} getPassiveRulesSync
 */
export function registerPassiveRuleHook(systemPrompt, getPassiveRulesSync) {
  if (typeof systemPrompt?.context !== 'function') return () => {}

  const disposer = systemPrompt.context({
    name: PASSIVE_RULES_CONTEXT_NAME,
    order: PASSIVE_RULES_CONTEXT_ORDER,
    text: (assemble) => {
      const touchedFiles = Array.isArray(assemble?.touchedFiles)
        ? assemble.touchedFiles
        : Array.isArray(assemble?.files)
          ? assemble.files
          : []
      const rules = getPassiveRulesSync()
      const matched = selectPassiveRulesForFiles(rules, touchedFiles)
      // DSH 0.4.1-alpha.1 PromptContext.text must return a string. Empty text
      // contributes nothing; returning undefined crashes prompt interpolation
      // (text.indexOf on undefined) on every model turn.
      return formatPassiveRulesContext(matched)
    },
  })

  return typeof disposer === 'function' ? disposer : () => {}
}
