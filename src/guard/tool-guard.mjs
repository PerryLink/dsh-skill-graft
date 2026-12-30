/**
 * @module dsh-skill-graft/guard/tool-guard
 * DSH 0.4.1-alpha.1 hard runtime permission guard (`ctx.tools.guard` returning reason string or undefined)
 * and pure synchronous session projection fold unit for cold-resume session truth.
 */

const FOREIGN_TO_DSH_DENY = {
  bash: ['bash', 'pwsh', 'pwsh_persistent', 'graft_run_script'],
  shell: ['bash', 'pwsh', 'pwsh_persistent', 'graft_run_script'],
  terminal: ['bash', 'pwsh', 'pwsh_persistent', 'graft_run_script'],
  write: ['write', 'str_replace_editor', 'apply_patch'],
  edit: ['edit', 'str_replace_editor', 'apply_patch'],
  multiedit: ['edit', 'str_replace_editor', 'apply_patch'],
  webfetch: ['web_fetch'],
  websearch: ['web_search'],
  subagent: ['subagent', 'subagent_oar', 'graft_run_forked'],
  task: ['subagent', 'subagent_oar', 'graft_run_forked'],
}

/**
 * Translate external `disallowed-tools` names (e.g., Claude `Write`, `Bash`) into DSH 0.4.x tool IDs.
 * @param {string[]} foreignTools
 * @returns {string[]}
 */
export function mapDisallowedToolsToDsh(foreignTools) {
  const denied = new Set()
  for (const raw of foreignTools ?? []) {
    const base = String(raw ?? '')
      .trim()
      .replace(/\(.*\)$/, '')
      .toLowerCase()
    if (!base) continue
    const mapped = FOREIGN_TO_DSH_DENY[base]
    if (mapped) {
      for (const m of mapped) denied.add(m)
    } else {
      denied.add(base)
    }
  }
  return [...denied]
}

/**
 * Mount a DSH 0.4.1-alpha.1 monotonic `tools.guard` rule enforcing active grafted skill deny sets.
 * Per DSH 0.4.x contract, returning a non-empty string denies the call; returning `undefined` allows it.
 *
 * @param {any} toolsService DSH `tools` service (or ctx containing `.tools`)
 * @param {() => Map<string, string[]>} getActiveDenyMap Map<skillName, dshToolNames[]>
 */
export function createSkillToolGuard(toolsService, getActiveDenyMap) {
  const tools = typeof toolsService?.guard === 'function' ? toolsService : toolsService?.tools

  function checkToolCall(toolName) {
    const target = String(toolName ?? '').toLowerCase()
    const active = getActiveDenyMap()
    for (const [skillName, deniedList] of active.entries()) {
      if (deniedList.includes(target)) {
        return {
          allowed: false,
          reason: `Tool "${toolName}" is blocked by active grafted skill "${skillName}" (disallowed-tools guard).`,
          skillName,
        }
      }
    }
    return { allowed: true }
  }

  let disposeGuard = () => {}
  if (typeof tools?.guard === 'function') {
    const d = tools.guard((exec) => {
      const toolName = exec?.name ?? exec?.toolName ?? ''
      const verdict = checkToolCall(toolName)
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
