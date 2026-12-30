/**
 * @module dsh-skill-graft/guard/tool-guard
 * DSH 0.4.x hard runtime permission guard (`ctx.tools.guard`) and
 * pure synchronous `ctx.sessionProjections` fold unit for cold-resume session truth.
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
 * Mount an order-independent `ctx.tools.guard` rule enforcing active grafted skill deny sets.
 * Works across both native and PTC (`run_code`) nested tool calls.
 *
 * @param {any} ctx
 * @param {() => Map<string, string[]>} getActiveDenyMap Map<skillName, dshToolNames[]>
 */
export function createSkillToolGuard(ctx, getActiveDenyMap) {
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
  if (typeof ctx?.tools?.guard === 'function') {
    const d = ctx.tools.guard((call) => {
      const toolName = call?.name ?? call?.toolName ?? ''
      const verdict = checkToolCall(toolName)
      if (!verdict.allowed) {
        return { deny: true, reason: verdict.reason }
      }
      return undefined
    })
    if (typeof d === 'function') disposeGuard = d
  }

  return {
    checkToolCall,
    dispose: () => disposeGuard(),
  }
}

/**
 * Pure synchronous `ctx.sessionProjections` unit (BOOST Cordis 4.3 discipline:
 * zero custom Session.append() events, 100% deterministic cold-resume reconstruction).
 */
export function createGraftSessionProjection() {
  return {
    id: 'perrylink-skill-graft:session-state',
    version: 1,
    initialState() {
      return {
        activeSkills: [],
        readSections: {},
        scriptRuns: 0,
      }
    },
    apply(state, event) {
      if (!event || typeof event !== 'object') return state
      const toolName = event.toolName ?? event.name ?? event.payload?.name
      const args = event.arguments ?? event.input ?? event.payload?.arguments ?? {}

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
    },
  }
}
