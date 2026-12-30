/**
 * @module dsh-skill-graft/provider/passive-rules
 * LEV-6 conditional passive rule router for Cursor `.cursor/rules/*.mdc` files.
 * Keeps passive rules out of `ctx.skills` catalog and injects them via `systemPrompt.context`
 * or `agent/pre-step` only when `alwaysApply` is true or touched files match `globs`.
 */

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
 * Wire passive `.mdc` rules into DSH `ctx.systemPrompt.context` or `ctx.on('agent/pre-step', ...)`.
 * Does NOT require `system-prompt:write` — uses append-only contextual injection.
 *
 * @param {any} ctx
 * @param {() => Promise<Array<{ name: string, globs: string[], alwaysApply: boolean, body: string }>> | Array<{ name: string, globs: string[], alwaysApply: boolean, body: string }>} getPassiveRules
 */
export function registerPassiveRuleHook(ctx, getPassiveRules) {
  const disposers = []

  async function resolveContext(event) {
    const touchedFiles = Array.isArray(event?.touchedFiles)
      ? event.touchedFiles
      : Array.isArray(event?.files)
        ? event.files
        : []
    const rules = await getPassiveRules()
    const matched = selectPassiveRulesForFiles(rules, touchedFiles)
    return formatPassiveRulesContext(matched)
  }

  if (typeof ctx?.systemPrompt?.context === 'function') {
    const d = ctx.systemPrompt.context('perrylink-skill-graft:passive-rules', (event) => resolveContext(event))
    if (typeof d === 'function') disposers.push(d)
  } else if (typeof ctx?.on === 'function') {
    const d = ctx.on('agent/pre-step', async (event) => {
      const text = await resolveContext(event)
      if (text && Array.isArray(event?.contextSegments)) {
        event.contextSegments.push(text)
      }
      return text || undefined
    })
    if (typeof d === 'function') disposers.push(d)
  }

  return () => {
    for (const d of disposers) {
      try {
        d()
      } catch {
        // Isolate disposal errors
      }
    }
  }
}
