/**
 * @module dsh-skill-graft/fork/fork-runner
 * Revives Claude Code `context: fork` / `Explore` / `Plan` external skills natively
 * on DSH 0.4.x via `ctx.agents.create()` (or fallback `subagent` tool) with read-only
 * `tools.guard` isolation so verbose analysis never pollutes the main session context.
 */

import { mapDisallowedToolsToDsh } from '../guard/tool-guard.mjs'
import { withScopedAbort, isAbortCancellation, combineAbortSignals } from '../runtime.mjs'

const READ_ONLY_DENY = mapDisallowedToolsToDsh(['Write', 'Edit', 'Bash'])

/**
 * Run a grafted skill inside an isolated DSH 0.4.x agent turn.
 *
 * @param {any} ctx
 * @param {{ name: string, body: string, metadata?: { archetype?: string } }} skill
 * @param {{ task: string, readOnly?: boolean, timeoutMs?: number, signal?: AbortSignal }} input
 */
export async function runForkedGraftSkill(ctx, skill, input) {
  const readOnly = input.readOnly !== false
  const deniedTools = readOnly ? READ_ONLY_DENY : []
  const prompt = [
    `Execute grafted skill "${skill.name}" in an isolated context and return only the distilled conclusion.`,
    '',
    '## Skill Instructions',
    skill.body,
    '',
    '## Task',
    String(input.task ?? '').trim(),
  ].join('\n')

  const timeoutMs = typeof input.timeoutMs === 'number' && input.timeoutMs > 0 ? input.timeoutMs : 60000
  const combined = combineAbortSignals([ctx?.fiber?.signal, input.signal])
  const parentSignal = combined.signal

  try {
    return await withScopedAbort(parentSignal, timeoutMs, async (signal) => {
      const agents = typeof ctx?.get === 'function' ? ctx.get('agents') : ctx?.agents
      if (typeof agents?.create === 'function') {
        const agent = await agents.create({
          label: `graft-fork:${skill.name}`,
          deniedTools,
          signal,
        })
        try {
          const res = await agent.run({ prompt, signal })
          return {
            ok: true,
            mode: 'ctx.agents.create',
            skill: skill.name,
            readOnly,
            summary: String(res?.text ?? res?.summary ?? res ?? ''),
          }
        } finally {
          if (typeof agent?.dispose === 'function') await agent.dispose()
        }
      }

      return {
        ok: false,
        mode: 'unavailable',
        skill: skill.name,
        readOnly,
        summary: 'Isolated agent execution requires DSH 0.4.x ctx.agents.create().',
      }
    })
  } catch (e) {
    if (isAbortCancellation(e, parentSignal)) {
      return {
        ok: false,
        code: 'CANCELLED',
        mode: 'cancelled',
        skill: skill.name,
        readOnly,
        summary: 'Forked skill execution cancelled by fiber or session abort signal.',
      }
    }
    throw e
  } finally {
    combined.dispose()
  }
}
