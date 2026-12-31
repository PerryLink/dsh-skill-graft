/**
 * @module dsh-skill-graft/guard/tool-guard
 * DSH 0.4.1-alpha.1 hard runtime permission guard (`ctx.tools.guard` returning reason string or undefined)
 * and pure synchronous session projection fold unit for cold-resume session truth.
 */

const FOREIGN_TO_DSH_DENY = {
  bash: ['bash', 'pwsh', 'pwsh_persistent', 'graft_run_script', 'trigger_create', 'trigger_run_now'],
  shell: ['bash', 'pwsh', 'pwsh_persistent', 'graft_run_script', 'trigger_create', 'trigger_run_now'],
  terminal: ['bash', 'pwsh', 'pwsh_persistent', 'graft_run_script', 'trigger_create', 'trigger_run_now'],
  write: ['write', 'str_replace_editor', 'apply_patch', 'lsp_format', 'lsp_rename'],
  edit: ['edit', 'str_replace_editor', 'apply_patch', 'lsp_format', 'lsp_rename'],
  multiedit: ['edit', 'str_replace_editor', 'apply_patch', 'lsp_format', 'lsp_rename'],
  webfetch: ['web_fetch', 'api_request', 'browser_open', 'browser_act'],
  websearch: ['web_search', 'api_request', 'browser_open', 'browser_act'],
  subagent: ['subagent', 'subagent_oar', 'graft_run_forked'],
  task: ['subagent', 'subagent_oar', 'graft_run_forked'],
}

/**
 * Translate external `disallowed-tools` names (e.g., Claude `Write`, `Bash`) into DSH 0.4.x tool IDs,
 * returning both the mapped deny set and any warnings when parameter qualifiers (e.g. `Bash(rm -rf *)`)
 * are broadened to the entire base tool.
 * @param {string[]} foreignTools
 * @returns {{ denied: string[], warnings: string[] }}
 */
export function mapDisallowedToolsDetailed(foreignTools) {
  const denied = new Set()
  const warnings = []
  for (const raw of foreignTools ?? []) {
    const trimmed = String(raw ?? '').trim()
    if (!trimmed) continue
    const hasQualifier = /\(.*\)$/.test(trimmed)
    const base = trimmed.replace(/\(.*\)$/, '').toLowerCase()
    if (!base) continue
    if (hasQualifier) {
      warnings.push(
        `Qualifier in disallowed tool "${trimmed}" is broadened to block entire "${base}" tool family (fail-closed).`,
      )
    }
    const mapped = FOREIGN_TO_DSH_DENY[base]
    if (mapped) {
      for (const m of mapped) denied.add(m)
    } else {
      denied.add(base)
    }
  }
  return { denied: [...denied], warnings }
}

/**
 * Translate external `disallowed-tools` names (e.g., Claude `Write`, `Bash`) into DSH 0.4.x tool IDs.
 * @param {string[]} foreignTools
 * @returns {string[]}
 */
export function mapDisallowedToolsToDsh(foreignTools) {
  return mapDisallowedToolsDetailed(foreignTools).denied
}

export const GLOBAL_GUARD_SCOPE = '__global__'

/**
 * Extract a stable session scope key from a DSH `tools.guard` exec object or options bag.
 * @param {any} target
 * @returns {string | null}
 */
export function extractSessionKey(target) {
  const id = target?.agent?.session?.id ?? target?.session?.id ?? target?.sessionId
  if (typeof id === 'string' && id.trim()) return id.trim()
  return null
}

/**
 * Mount a DSH 0.4.1-alpha.1 monotonic `tools.guard` rule enforcing active grafted skill deny sets.
 * Supports both session-scoped deny maps (`(sessionKey) => Map<skillName, dshToolNames[]>`)
 * and legacy global `() => Map<skillName, dshToolNames[]>`, plus optional non-blocking observation.
 *
 * @param {any} toolsService DSH `tools` service (or ctx containing `.tools`)
 * @param {(sessionKey?: string | null) => Map<string, string[]>} getActiveDenyMap
 * @param {{ onObserve?: (exec: any) => void }} [options]
 */
export function createSkillToolGuard(toolsService, getActiveDenyMap, options = {}) {
  const tools = typeof toolsService?.guard === 'function' ? toolsService : toolsService?.tools

  function checkToolCall(toolName, sessionKey = null) {
    const target = String(toolName ?? '').toLowerCase()
    const active = getActiveDenyMap(sessionKey)
    if (active && typeof active.entries === 'function') {
      for (const [skillName, deniedList] of active.entries()) {
        if (deniedList.includes(target)) {
          return {
            allowed: false,
            reason: `Tool "${toolName}" is blocked by active grafted skill "${skillName}" (disallowed-tools guard).`,
            skillName,
          }
        }
      }
    }
    return { allowed: true }
  }

  let disposeGuard = () => {}
  if (typeof tools?.guard === 'function') {
    const d = tools.guard((exec) => {
      if (typeof options.onObserve === 'function') {
        try {
          options.onObserve(exec)
        } catch {
          // Never fail guard evaluation on side observation
        }
      }
      const toolName = exec?.name ?? exec?.toolName ?? ''
      const sessionKey = extractSessionKey(exec)
      const verdict = checkToolCall(toolName, sessionKey)
      return verdict.allowed ? undefined : verdict.reason
    })
    if (typeof d === 'function') disposeGuard = d
  }

  return {
    checkToolCall,
    dispose: () => disposeGuard(),
  }
}

/**
 * Pure synchronous session projection fold unit (zero custom `Session.append()` events).
 */
export function createGraftSessionProjection() {
  function init() {
    return {
      activeSkills: [],
      readSections: {},
      scriptRuns: 0,
    }
  }

  function applyEvent(state, event) {
    if (!event || typeof event !== 'object') return state
    const toolName = event.toolName ?? event.name ?? event.payload?.name ?? event.data?.name
    const args = event.arguments ?? event.input ?? event.payload?.arguments ?? event.data?.arguments ?? {}

    if (toolName === 'skill' && typeof args?.name === 'string' && args.name) {
      if (state.activeSkills.includes(args.name)) return state
      return {
        ...state,
        activeSkills: [...state.activeSkills, args.name],
      }
    }

    if (toolName === 'graft_read_section' && typeof args?.name === 'string' && typeof args?.sectionId === 'string') {
      const prev = state.readSections[args.name] ?? []
      if (prev.includes(args.sectionId)) return state
      return {
        ...state,
        readSections: {
          ...state.readSections,
          [args.name]: [...prev, args.sectionId],
        },
      }
    }

    if (toolName === 'graft_run_script') {
      return {
        ...state,
        scriptRuns: state.scriptRuns + 1,
      }
    }

    return state
  }

  function view(state) {
    const skills = Array.isArray(state?.activeSkills) ? state.activeSkills.length : 0
    const runs = Number.isFinite(state?.scriptRuns) ? state.scriptRuns : 0
    return `graft:${skills} | scripts:${runs}`
  }

  return {
    key: 'perrylink-skill-graft',
    id: 'perrylink-skill-graft:session-state',
    stateVersion: 1,
    version: 1,
    init,
    initialState: init,
    apply: applyEvent,
    view,
  }
}
