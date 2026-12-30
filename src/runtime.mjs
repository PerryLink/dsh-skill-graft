/**
 * @module dsh-skill-graft/runtime
 * Cordis 4.3 / DSH 0.4.x lifecycle, leak-free AbortController, PTC detection,
 * and strict dual-mode tool factory aligned with @perrylink/dsh-core contracts.
 */

export function ok(data) {
  return { ok: true, data }
}

export function err(code, message, details) {
  return details ? { ok: false, error: { code, message, details } } : { ok: false, error: { code, message } }
}

export function isFiberLive(ctx) {
  const fiber = ctx?.fiber
  if (!fiber) return true
  if (typeof fiber.isLive === 'boolean') return fiber.isLive
  if (typeof fiber.isDisposed === 'boolean') return !fiber.isDisposed
  if (typeof fiber.active === 'boolean') return fiber.active
  return true
}

export function registerSafeEffect(ctx, setup, label) {
  if (!isFiberLive(ctx)) return () => {}
  if (typeof ctx?.effect === 'function') {
    return ctx.effect(setup, label)
  }
  const disposer = setup()
  return typeof disposer === 'function' ? disposer : () => {}
}

export async function withScopedAbort(parentSignals, timeoutMs, fn) {
  const parents = Array.isArray(parentSignals)
    ? parentSignals.filter(Boolean)
    : parentSignals
      ? [parentSignals]
      : []

  const controller = new AbortController()
  const cleanups = []

  for (const sig of parents) {
    if (sig.aborted) {
      controller.abort(sig.reason ?? new DOMException('Aborted', 'AbortError'))
      break
    }
    const onAbort = () => {
      if (!controller.signal.aborted) {
        controller.abort(sig.reason ?? new DOMException('Aborted', 'AbortError'))
      }
    }
    sig.addEventListener('abort', onAbort, { once: true })
    cleanups.push(() => sig.removeEventListener('abort', onAbort))
  }

  let timer = null
  if (!controller.signal.aborted && typeof timeoutMs === 'number' && timeoutMs > 0) {
    timer = setTimeout(() => {
      if (!controller.signal.aborted) {
        controller.abort(new DOMException(`Operation timed out after ${timeoutMs}ms`, 'TimeoutError'))
      }
    }, timeoutMs)
    if (typeof timer.unref === 'function') timer.unref()
  }

  try {
    return await fn(controller.signal)
  } finally {
    if (timer !== null) clearTimeout(timer)
    for (const cleanup of cleanups) cleanup()
  }
}

/**
 * Detect whether the current DSH host/session exposes PTC (`run_code` root tool).
 * @param {any} ctx
 * @returns {boolean}
 */
export function isPtcMode(ctx) {
  if (ctx?.ptcRuntime?.language === 'typescript') return true
  const tools = ctx?.tools
  if (!tools) return false
  if (typeof tools.get === 'function') {
    try {
      if (tools.get('run_code')) return true
    } catch {
      // Ignore host-specific lookup errors
    }
  }
  return false
}

/**
 * Enforce PerryLink v4.0 strict dual-mode tool invariants:
 * - single-line description <= 200 chars
 * - strict parameters & output.schema (no additionalProperties: true)
 * - synchronous pure isConcurrencySafe predicate
 */
export function createDualModeTool(spec) {
  if (typeof spec?.name !== 'string' || !spec.name.trim()) {
    throw new TypeError('createDualModeTool: name is required')
  }
  if (typeof spec.description !== 'string' || !spec.description.trim()) {
    throw new TypeError(`createDualModeTool(${spec.name}): description is required`)
  }
  if (spec.description.includes('\n') || spec.description.length > 200) {
    throw new RangeError(
      `createDualModeTool(${spec.name}): description must be single-line <= 200 chars (got ${spec.description.length})`,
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
    description: spec.description,
    parameters: spec.parameters,
    output: {
      schema: spec.outputSchema,
      render: typeof spec.render === 'function' ? spec.render : (data) => JSON.stringify(data),
    },
    isConcurrencySafe: typeof spec.isConcurrencySafe === 'function' ? spec.isConcurrencySafe : () => false,
    ...(spec.deferLoading ? { deferLoading: true } : {}),
    execute: spec.execute,
  }
}
