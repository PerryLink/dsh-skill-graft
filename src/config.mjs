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
  const hostVolatile = initial && typeof initial.get === 'function' ? initial : null
  const seed = hostVolatile ? (hostVolatile.get() ?? {}) : (initial ?? {})
  let state = {
    ...DEFAULT_CONFIG,
    ...seed,
    disabledSkills: Array.isArray(seed.disabledSkills) ? [...seed.disabledSkills] : [],
    trustOverrides: seed.trustOverrides && typeof seed.trustOverrides === 'object' ? { ...seed.trustOverrides } : {},
  }
  const listeners = new Set()

  function get() {
    const live = hostVolatile ? (hostVolatile.get() ?? {}) : null
    const merged = live ? { ...state, ...live } : state
    return {
      ...merged,
      disabledSkills: Array.isArray(merged.disabledSkills) ? [...merged.disabledSkills] : [...state.disabledSkills],
      trustOverrides:
        merged.trustOverrides && typeof merged.trustOverrides === 'object'
          ? { ...state.trustOverrides, ...merged.trustOverrides }
          : { ...state.trustOverrides },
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

/**
 * Zero-dependency Standard Schema V1 synchronous validator for `GraftConfig`.
 * Aligns with Cordis 4.0-rc.17+ (#501/#482) `schema` option (replacing deprecated `Config`)
 * and executes synchronously so Cordis skips validation inertia.
 */
export const graftConfigSchema = Object.freeze({
  '~standard': Object.freeze({
    version: 1,
    vendor: 'dsh-skill-graft',
    validate(input) {
      if (input === undefined || input === null) return { value: {} }
      if (typeof input !== 'object' || Array.isArray(input)) {
        return { issues: [{ message: 'GraftConfig must be a plain object' }] }
      }
      const issues = []
      const cfg = /** @type {Record<string, unknown>} */ (input)
      if (cfg.entries !== undefined && !Array.isArray(cfg.entries)) {
        issues.push({ message: 'entries must be an array', path: ['entries'] })
      }
      for (const key of ['lockfilePath', 'telemetryPath']) {
        const v = cfg[key]
        if (v !== undefined && v !== null && v !== false && typeof v !== 'string') {
          issues.push({ message: `${key} must be a string, null, or false`, path: [key] })
        }
      }
      for (const key of ['storeRoot', 'dshHome', 'projectDir']) {
        const v = cfg[key]
        if (v !== undefined && typeof v !== 'string') {
          issues.push({ message: `${key} must be a string`, path: [key] })
        }
      }
      if (cfg.autoHydrate !== undefined && typeof cfg.autoHydrate !== 'boolean') {
        issues.push({ message: 'autoHydrate must be a boolean', path: ['autoHydrate'] })
      }
      for (const key of [
        'defaultTimeoutMs',
        'catalogBudgetChars',
        'graduationCallThreshold7d',
        'graduationScriptThreshold7d',
      ]) {
        const v = cfg[key]
        if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v <= 0)) {
          issues.push({ message: `${key} must be a positive finite number`, path: [key] })
        }
      }
      if (issues.length > 0) return { issues }
      return { value: cfg }
    },
  }),
})
