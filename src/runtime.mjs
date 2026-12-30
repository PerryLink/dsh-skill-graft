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
 * Safely convert any thrown value (including Cordis 4.0-rc.17 #496 raw non-Error
 * fiber rejections) into a readable string without assuming `err instanceof Error`.
 * @param {unknown} value
 * @returns {string}
 */
export function toErrorMessage(value) {
  if (value instanceof Error) return value.message || value.name
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && 'message' in value && typeof value.message === 'string') {
    return value.message
  }
  try {
    return String(value)
  } catch {
    return 'Unknown error'
  }
}

/**
 * Detect whether an error was caused by an upstream AbortSignal (such as Cordis
 * #499 synchronous `fiber.signal` cancellation on plugin unload/HMR).
 * @param {unknown} error
 * @param {AbortSignal | undefined} parentSignal
 * @returns {boolean}
 */
export function isAbortCancellation(error, parentSignal) {
  if (!parentSignal?.aborted) return false
  if (error === parentSignal.reason) return true
  if (error && typeof error === 'object' && (error.name === 'AbortError' || error.code === 'ABORT_ERR')) {
    return true
  }
  return false
}

/**
 * Dual-track service publication compatible with both:
 * - DSH 0.4.x (`@deepseek-ai/cordis@4.3`): imperative `ctx.provide(name, serviceValue)`
 * - Upstream Cordis `4.0.0-rc.17+` (#503/#506): fiber-scoped static `provide` ownership where
 *   `ctx.provide(names, callback)` expects a function and rejects plain objects with TypeError.
 *
 * Returns a LIFO disposer function to withdraw the service before tearing down internals.
 *
 * @param {any} ctx
 * @param {string} serviceName
 * @param {Record<string, unknown>} serviceValue
 * @returns {() => void}
 */
export function provideServiceCompat(ctx, serviceName, serviceValue) {
  if (!ctx || !isFiberLive(ctx)) return () => {}

  if (typeof ctx.provide === 'function') {
    try {
      const disposer = ctx.provide(serviceName, serviceValue)
      if (typeof disposer === 'function') return disposer
      if (disposer && typeof disposer.dispose === 'function') {
        return () => disposer.dispose()
      }
      return () => {}
    } catch (e) {
      // Upstream Cordis 4.0-rc.17+ (#503): `ctx.provide(names, callback)` throws TypeError
      // when given a service instance object; fall through to fiber-owned slot assignment.
      if (!(e instanceof TypeError)) throw e
    }
  }

  if (typeof ctx.set === 'function') {
    ctx.set(serviceName, serviceValue)
    return () => {
      try {
        ctx.set(serviceName, undefined)
      } catch {
        // Ignore teardown errors on disposed contexts
      }
    }
  }

  return () => {}
}

/**
 * Combine parent AbortSignal (e.g. Cordis #499 `ctx.fiber.signal`) with a bounded timeout
 * and fail fast when the parent signal is already aborted.
 * @template T
 * @param {AbortSignal | undefined} parentSignal
 * @param {number} timeoutMs
 * @param {(signal: AbortSignal) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withScopedAbort(parentSignal, timeoutMs, fn) {
  if (parentSignal?.aborted) {
    throw parentSignal.reason ?? Object.assign(new Error('Operation cancelled by aborted signal'), { name: 'AbortError' })
  }
  const controller = new AbortController()
  const onParentAbort = () => {
    controller.abort(
      parentSignal?.reason ?? Object.assign(new Error('Operation cancelled by aborted signal'), { name: 'AbortError' }),
    )
  }
  if (parentSignal) {
    parentSignal.addEventListener('abort', onParentAbort, { once: true })
  }
  const timer = setTimeout(() => {
    controller.abort(Object.assign(new Error(`Operation timed out after ${timeoutMs}ms`), { name: 'TimeoutError' }))
  }, timeoutMs)
  if (typeof timer?.unref === 'function') timer.unref()
  try {
    return await fn(controller.signal)
  } finally {
    clearTimeout(timer)
    if (parentSignal) {
      parentSignal.removeEventListener('abort', onParentAbort)
    }
  }
}

/**
 * Fuse several parent AbortSignals with a bounded AbortController so long-lived
 * Cordis fiber signals never retain listeners after a scoped operation ends.
 * Call `dispose()` in a finally block when the derived signal is no longer needed.
 * @param {Array<AbortSignal | undefined | null>} signals
 * @returns {{ signal: AbortSignal | undefined, dispose: () => void }}
 */
export function combineAbortSignals(signals) {
  const active = (Array.isArray(signals) ? signals : [signals]).filter(
    (s) => s && typeof s.aborted === 'boolean' && typeof s.addEventListener === 'function',
  )
  if (active.length === 0) return { signal: undefined, dispose: () => {} }
  if (active.length === 1) return { signal: active[0], dispose: () => {} }
  const alreadyAborted = active.find((s) => s.aborted)
  if (alreadyAborted) {
    const controller = new AbortController()
    controller.abort(alreadyAborted.reason)
    return { signal: controller.signal, dispose: () => {} }
  }
  const controller = new AbortController()
  const listeners = []
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    for (const [source, onAbort] of listeners) {
      try {
        source.removeEventListener('abort', onAbort)
      } catch {
        // Ignore teardown errors on exotic signal implementations
      }
    }
    listeners.length = 0
  }
  for (const source of active) {
    const onAbort = () => {
      controller.abort(source.reason)
      dispose()
    }
    source.addEventListener('abort', onAbort, { once: true })
    listeners.push([source, onAbort])
  }
  return { signal: controller.signal, dispose }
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
