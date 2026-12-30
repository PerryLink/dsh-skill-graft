/**
 * @module dsh-skill-graft/runtime
 * Cordis 4.3 lifecycle helpers, optional service injection (`ctx.inject`),
 * structured result builders, and dual-mode (PTC + Native) tool factory
 * enforcing DSH 0.4.1-alpha.1 strict schema & ContentBlock[] render invariants.
 */

export const MAX_TOOL_DESCRIPTION_CHARS = 200

/**
 * Guard against disposed Cordis 4.3 fibers before registering late effects or callbacks.
 * @param {any} ctx
 * @returns {boolean}
 */
export function isFiberLive(ctx) {
  if (!ctx) return true
  if (ctx.fiber && ctx.fiber.isLive === false) return false
  if (ctx.fiber && ctx.fiber.isDisposed === true) return false
  if (ctx.fiber?.signal?.aborted) return false
  return true
}

/**
 * Register a named Cordis 4.3 effect if available; otherwise execute once and return disposer.
 * @param {any} ctx
 * @param {() => (() => void) | void} setup
 * @param {string} label
 */
export function registerSafeEffect(ctx, setup, label = 'skill-graft') {
  if (!isFiberLive(ctx)) return () => {}
  if (typeof ctx?.effect === 'function') {
    return ctx.effect(setup, label)
  }
  const disposer = setup()
  return typeof disposer === 'function' ? disposer : () => {}
}

/**
 * Mount an optional DSH service lazily via Cordis 4.3 `ctx.inject([serviceName], ...)`
 * (preventing static `inject` startup deadlocks), with graceful fallback for lightweight mocks.
 *
 * @param {any} ctx
 * @param {string} serviceName
 * @param {(service: any, scope: any) => (() => void) | void} fn
 */
export function withOptionalService(ctx, serviceName, fn) {
  if (!isFiberLive(ctx)) return () => {}

  if (typeof ctx?.inject === 'function') {
    const disposer = ctx.inject([serviceName], (scope) => {
      if (!isFiberLive(ctx) || !isFiberLive(scope)) return
      const service = typeof scope?.get === 'function' ? scope.get(serviceName) : scope?.[serviceName]
      if (!service) return
      return registerSafeEffect(scope, () => fn(service, scope), `skill-graft:${serviceName}`)
    })
    return typeof disposer === 'function' ? disposer : () => {}
  }

  const direct = typeof ctx?.get === 'function' ? ctx.get(serviceName) : ctx?.[serviceName]
  if (!direct) return () => {}
  return registerSafeEffect(ctx, () => fn(direct, ctx), `skill-graft:${serviceName}`)
}

/**
 * Combine parent AbortSignal with a bounded timeout and clean up listeners without leaks.
 * @template T
 * @param {AbortSignal | undefined} parentSignal
 * @param {number} timeoutMs
 * @param {(signal: AbortSignal) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withScopedAbort(parentSignal, timeoutMs, fn) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  const combined = parentSignal ? AbortSignal.any([parentSignal, timeoutSignal]) : timeoutSignal
  return await fn(combined)
}

/**
 * Detect whether the current DSH 0.4.x runtime is operating in PTC (`run_code`) mode.
 * @param {any} ctx
 * @returns {boolean}
 */
export function isPtcMode(ctx) {
  if (!ctx) return false
  // Never touch a provided Cordis service property without an inject declaration;
  // read optional services through ctx.get(), which is legal on every scope.
  const read = (name) => (typeof ctx.get === 'function' ? ctx.get(name) : ctx[name])
  if (read('ptcRuntime') || read('ptc')) return true
  const tools = read('tools')
  if (typeof tools?.get === 'function') {
    return Boolean(tools.get('run_code'))
  }
  if (typeof tools?.getAll === 'function') {
    try {
      return tools.getAll().some((t) => t?.name === 'run_code')
    } catch {
      return false
    }
  }
  return false
}

/**
 * Build a structured tool result envelope compatible with `@perrylink/dsh-core/runtime/result`.
 * @param {Record<string, unknown>} data
 */
export function ok(data) {
  return { ok: true, data }
}

/**
 * @param {string} code
 * @param {string} message
 * @param {Record<string, unknown>} [details]
 */
export function err(code, message, details = {}) {
  return { ok: false, error: { code, message, ...details } }
}

/**
 * Build a DSH 0.4.1-alpha.1 dual-mode tool descriptor enforcing:
 * - single-line description <= 200 chars
 * - strict parameters & output.schema (no additionalProperties: true)
 * - `output.render(args, value)` returning `ContentBlock[]` (`[{ type: 'text', text }]`)
 * - explicit `isConcurrencySafe`
 *
 * @param {{
 *   name: string,
 *   description: string,
 *   parameters: Record<string, unknown>,
 *   outputSchema: Record<string, unknown>,
 *   isConcurrencySafe: (input: any) => boolean,
 *   render: (args: any, value: any) => Array<{ type: 'text', text: string }> | string,
 *   execute: (input: any, execCtx?: any) => Promise<any>,
 * }} spec
 */
export function createDualModeTool(spec) {
  const cleanDesc = String(spec.description ?? '').replace(/\s+/g, ' ').trim()
  if (!cleanDesc || cleanDesc.length > MAX_TOOL_DESCRIPTION_CHARS) {
    throw new RangeError(
      `Tool "${spec.name}" description must be 1..${MAX_TOOL_DESCRIPTION_CHARS} single-line chars (got ${cleanDesc.length})`,
    )
  }
  if (!spec.parameters || spec.parameters.additionalProperties === true) {
    throw new TypeError(`createDualModeTool(${spec.name}): parameters must forbid additionalProperties: true`)
  }
  if (!spec.outputSchema || spec.outputSchema.additionalProperties === true) {
    throw new TypeError(`createDualModeTool(${spec.name}): outputSchema must forbid additionalProperties: true`)
  }

  return {
    name: spec.name,
    description: cleanDesc,
    parameters: spec.parameters,
    output: {
      schema: spec.outputSchema,
      render(args, value) {
        const rendered = spec.render(args, value)
        if (Array.isArray(rendered)) return rendered
        return [{ type: 'text', text: String(rendered ?? '') }]
      },
    },
    isConcurrencySafe: spec.isConcurrencySafe,
    execute: spec.execute,
  }
}
