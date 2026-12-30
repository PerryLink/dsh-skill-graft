/**
 * @module dsh-skill-graft/config
 * LEV-3 volatile() hot configuration manager so trust tiers, toggles, and budgets
 * update live without restarting the plugin or dropping active sessions.
 */

export const DEFAULT_CONFIG = Object.freeze({
  defaultTimeoutMs: 30000,
  catalogBudgetChars: 8000,
  graduationCallThreshold7d: 20,
  graduationScriptThreshold7d: 10,
  disabledSkills: [],
  trustOverrides: {},
})

/**
 * Create a reactive volatile configuration container.
 * @param {Partial<typeof DEFAULT_CONFIG>} [initial]
 */
export function createVolatileConfig(initial = {}) {
  let state = {
    ...DEFAULT_CONFIG,
    ...initial,
    disabledSkills: Array.isArray(initial.disabledSkills) ? [...initial.disabledSkills] : [],
    trustOverrides: initial.trustOverrides && typeof initial.trustOverrides === 'object' ? { ...initial.trustOverrides } : {},
  }
  const listeners = new Set()

  function get() {
    return {
      ...state,
      disabledSkills: [...state.disabledSkills],
      trustOverrides: { ...state.trustOverrides },
    }
  }

  function update(patch) {
    if (!patch || typeof patch !== 'object') return get()
    state = {
      ...state,
      ...patch,
      disabledSkills: Array.isArray(patch.disabledSkills) ? [...patch.disabledSkills] : state.disabledSkills,
      trustOverrides:
        patch.trustOverrides && typeof patch.trustOverrides === 'object'
          ? { ...state.trustOverrides, ...patch.trustOverrides }
          : state.trustOverrides,
    }
    const snap = get()
    for (const fn of listeners) {
      try {
        fn(snap)
      } catch {
        // Isolate subscriber errors
      }
    }
    return snap
  }

  function setSkillEnabled(skillName, enabled) {
    const set = new Set(state.disabledSkills)
    if (enabled) set.delete(skillName)
    else set.add(skillName)
    return update({ disabledSkills: [...set] })
  }

  function setTrustTier(skillName, tier) {
    if (!['quarantined', 'sandboxed', 'trusted'].includes(tier)) {
      throw new RangeError(`Invalid trust tier: ${tier}`)
    }
    return update({ trustOverrides: { ...state.trustOverrides, [skillName]: tier } })
  }

  function subscribe(fn) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  }

  return { get, update, setSkillEnabled, setTrustTier, subscribe }
}
