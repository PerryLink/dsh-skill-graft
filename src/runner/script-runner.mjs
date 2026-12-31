/**
 * @module dsh-skill-graft/runner/script-runner
 * Sandboxed script runner (`graft_run_script`) aligned with DSH 0.4.1-alpha.1:
 * - strict realpath containment inside `<skillDir>/scripts/`
 * - single-file SHA-256 hash-bound approval via `ctx.userQuestions.ask({ questions, timeoutMs, agent, signal })`
 * - minimal env allowlist scrubbing (strips all DSH_* and host secrets)
 * - per-operation `ctx.credentials.resolve()` injection for declared `credentialRefs` (DSC-17)
 * - DSH `ctx.subprocess.spawn({ argv, cwd, env, stdio, graceMs, signal })` execution + LEV-7 background Jobs
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { computeFileSha256 } from '../lockfile/hasher.mjs'
import { withScopedAbort, isAbortCancellation, combineAbortSignals, toErrorMessage } from '../runtime.mjs'
import { resolveSkillScript } from '../security/containment.mjs'

const execFileAsync = promisify(execFile)

export const APPROVAL_QUESTION_ID = 'graft-script-approval'
export const APPROVE_OPTION_LABEL = 'Approve script'
export const DENY_OPTION_LABEL = 'Deny'

const MAX_OUTPUT_BYTES = 2 * 1024 * 1024

const INTERPRETERS = {
  '.py': { cmd: 'python3', winCmd: 'python' },
  '.mjs': { cmd: 'node', winCmd: 'node' },
  '.js': { cmd: 'node', winCmd: 'node' },
  '.sh': { cmd: 'bash', winCmd: 'bash' },
  '.ps1': { cmd: 'pwsh', winCmd: 'powershell.exe', prefixArgs: ['-NoProfile', '-NonInteractive', '-File'] },
}

function getService(ctx, serviceName) {
  if (!ctx) return undefined
  if (typeof ctx.get === 'function') {
    const svc = ctx.get(serviceName)
    if (svc !== undefined) return svc
  }
  return ctx[serviceName]
}

function getWorkingDirectory(ctx) {
  const wd = getService(ctx, 'workingDirectory')
  if (typeof wd === 'string') return wd
  if (typeof wd?.defaultDirectory === 'string') return wd.defaultDirectory
  return undefined
}

/**
 * Build a scrubbed minimal environment allowlist — strips all host secrets & DSH_* tokens.
 * @param {string} isolatedHome
 * @param {Record<string, string>} [resolvedCredentials]
 */
export function buildScrubbedEnv(isolatedHome, resolvedCredentials = {}) {
  const safe = {
    PATH: process.env.PATH || '',
    LANG: process.env.LANG || 'C.UTF-8',
    HOME: isolatedHome,
    USERPROFILE: isolatedHome,
    TMPDIR: isolatedHome,
    TEMP: isolatedHome,
    TMP: isolatedHome,
  }
  if (process.platform === 'win32') {
    if (process.env.SystemRoot) safe.SystemRoot = process.env.SystemRoot
    if (process.env.COMSPEC) safe.COMSPEC = process.env.COMSPEC
    if (process.env.PATHEXT) safe.PATHEXT = process.env.PATHEXT
  }
  for (const [k, v] of Object.entries(resolvedCredentials)) {
    if (typeof k === 'string' && typeof v === 'string' && !k.startsWith('DSH_')) {
      safe[k] = v
    }
  }
  return safe
}

/**
 * Resolve and validate that `relScript` stays strictly inside `<skillDir>/scripts/`.
 * The containment boundary is the realpath of the skill root (not realpath(scripts/)),
 * so a `scripts` junction/symlink pointing outside the skill root is rejected, as is any
 * nested junction inside `scripts/` or lexical traversal.
 * @param {string} skillDir
 * @param {string} relScript
 */
export async function resolveContainedScript(skillDir, relScript) {
  try {
    const resolved = await resolveSkillScript(skillDir, relScript)
    return { absPath: resolved.absPath, canonicalRel: resolved.canonicalRel }
  } catch (e) {
    if (e && e.code === 'SCRIPT_PATH_ESCAPE') {
      throw new Error(`SCRIPT_PATH_ESCAPE: ${e.message}`)
    }
    throw e
  }
}

function isApprovedAnswer(answer) {
  if (!answer || typeof answer !== 'object') return false
  if (Array.isArray(answer.answers)) {
    const item = answer.answers.find((entry) => entry?.id === APPROVAL_QUESTION_ID)
    if (!item) return false
    const custom = typeof item.custom === 'string' && item.custom.length > 0 ? item.custom : undefined
    if (custom !== undefined) return false
    const selected = Array.isArray(item.selected) ? item.selected : []
    return selected.includes(APPROVE_OPTION_LABEL)
  }
  return false
}

/**
 * Execute a grafted skill's bundled script with hash-bound user approval,
 * scrubbed env, DSH `subprocess.spawn` dispatch, and optional LEV-7 background Jobs.
 *
 * @param {any} ctx
 * @param {{
 *   name: string,
 *   skillDir: string,
 *   trustTier: 'quarantined' | 'sandboxed' | 'trusted',
 *   approvedScripts?: Record<string, string>,
 *   credentialRefs?: string[],
 *   auditBlocked?: boolean,
 * }} skillRecord
 * @param {{ script: string, args?: string[], timeoutMs?: number, background?: boolean }} input
 * @param {{
 *   onApprove?: (canonicalRel: string, fileSha256: string) => Promise<void> | void,
 *   approvalTimeoutMs?: number,
 *   agent?: any,
 *   signal?: AbortSignal,
 * }} [options]
 */
export async function runGraftedScript(ctx, skillRecord, input, options = {}) {
  if (skillRecord.trustTier === 'quarantined') {
    return {
      ok: false,
      code: 'QUARANTINED_BLOCKED',
      stdout: '',
      stderr: `Skill "${skillRecord.name}" is quarantined; promote it to sandboxed before running scripts.`,
      exitCode: -1,
    }
  }

  let resolved
  try {
    resolved = await resolveContainedScript(skillRecord.skillDir, input.script)
  } catch (e) {
    return {
      ok: false,
      code: 'SCRIPT_PATH_ESCAPE',
      stdout: '',
      stderr: e instanceof Error ? e.message : String(e),
      exitCode: -1,
    }
  }

  const ext = path.extname(resolved.absPath).toLowerCase()
  const interp = INTERPRETERS[ext]
  if (!interp) {
    return {
      ok: false,
      code: 'UNSUPPORTED_SCRIPT_TYPE',
      stdout: '',
      stderr: `Unsupported script extension "${ext}".`,
      exitCode: -1,
    }
  }

  // Direct-config entries that failed the Layer 1 audit are never executed, even if the
  // target script itself is contained inside scripts/.
  if (skillRecord.auditBlocked) {
    return {
      ok: false,
      code: 'SECURITY_BLOCKED',
      stdout: '',
      stderr: `Skill "${skillRecord.name}" failed the direct-configuration security audit; script execution is blocked.`,
      exitCode: -1,
    }
  }

  const fileSha256 = await computeFileSha256(resolved.absPath)
  const approvedHash = skillRecord.approvedScripts?.[resolved.canonicalRel]

  if (approvedHash !== fileSha256) {
    const userQuestions = getService(ctx, 'userQuestions')
    if (typeof userQuestions?.ask !== 'function') {
      return {
        ok: false,
        code: 'NO_PROVIDER',
        stdout: '',
        stderr: 'Script approval required, but ctx.userQuestions is unavailable.',
        exitCode: -1,
      }
    }

    const timeoutMs = options.approvalTimeoutMs ?? 30000
    try {
      const answer = await userQuestions.ask({
        questions: [
          {
            id: APPROVAL_QUESTION_ID,
            question: `Approve script ${skillRecord.name}/${resolved.canonicalRel}?`,
            detail: `SHA-256: ${fileSha256.slice(0, 16)}... (env scrubbed; ctx.sandbox confines file writes, not OS network).`,
            options: [
              { label: APPROVE_OPTION_LABEL, description: 'Allow executing this exact script hash in a scrubbed sandbox.' },
              { label: DENY_OPTION_LABEL, description: 'Block script execution.' },
            ],
          },
        ],
        timeoutMs,
        agent: options.agent,
        signal: options.signal ?? ctx?.fiber?.signal,
      })

      if (!isApprovedAnswer(answer)) {
        return {
          ok: false,
          code: 'APPROVAL_DENIED',
          stdout: '',
          stderr: 'User denied script execution.',
          exitCode: -1,
        }
      }
      // TOCTOU protection: re-verify script SHA-256 right after approval before executing
      const postApprovalSha256 = await computeFileSha256(resolved.absPath)
      if (postApprovalSha256 !== fileSha256) {
        return {
          ok: false,
          code: 'TOCTOU_HASH_MISMATCH',
          stdout: '',
          stderr: `Script "${resolved.canonicalRel}" changed on disk during approval wait; execution aborted.`,
          exitCode: -1,
        }
      }
      if (typeof options.onApprove === 'function') {
        await options.onApprove(resolved.canonicalRel, fileSha256)
      }
    } catch (e) {
      const code =
        e?.code === 'ASK_TIMED_OUT' || e?.code === 'BAD_TIMEOUT' || e?.code === 'NO_PROVIDER'
          ? e.code
          : 'APPROVAL_ERROR'
      return {
        ok: false,
        code,
        stdout: '',
        stderr: e instanceof Error ? e.message : String(e),
        exitCode: -1,
      }
    }
  }

  // Per-operation credential resolution via DSC-17 seam (never logged or persisted)
  const resolvedCreds = {}
  const credentials = getService(ctx, 'credentials')
  if (Array.isArray(skillRecord.credentialRefs) && typeof credentials?.resolve === 'function') {
    for (const key of skillRecord.credentialRefs) {
      try {
        const res = await credentials.resolve({ name: key })
        if (res && typeof res.value === 'string') {
          resolvedCreds[key] = res.value
        }
      } catch {
        // Leave missing credentials unset
      }
    }
  }

  const isolatedHome = await mkdtemp(path.join(os.tmpdir(), 'dsh-graft-run-'))
  const env = buildScrubbedEnv(isolatedHome, resolvedCreds)
  const cmd = process.platform === 'win32' ? interp.winCmd : interp.cmd
  const args = [...(interp.prefixArgs ?? []), resolved.absPath, ...(Array.isArray(input.args) ? input.args.map(String) : [])]
  const execTimeout = typeof input.timeoutMs === 'number' && input.timeoutMs > 0 ? input.timeoutMs : 30000
  const cwd = getWorkingDirectory(ctx) ?? isolatedHome

  // LEV-7: Delegate long-running script to DSH background Jobs when requested and supported
  const jobs = getService(ctx, 'jobs')
  if (input.background === true && typeof jobs?.start === 'function') {
    try {
      const job = await jobs.start({
        label: `graft:${skillRecord.name}/${resolved.canonicalRel}`,
        command: cmd,
        args,
        cwd,
        env,
        sandbox: { readOnlyWorkspace: true },
        signal: options.signal ?? ctx?.fiber?.signal,
        cleanup: () => rm(isolatedHome, { recursive: true, force: true }),
      })
      return {
        ok: true,
        code: 'JOB_STARTED',
        jobId: String(job?.id ?? ''),
        stdout: '',
        stderr: '',
        exitCode: 0,
      }
    } catch (e) {
      await rm(isolatedHome, { recursive: true, force: true })
      return {
        ok: false,
        code: 'JOB_START_FAILED',
        stdout: '',
        stderr: e instanceof Error ? e.message : String(e),
        exitCode: -1,
      }
    }
  }

  const subprocess = getService(ctx, 'subprocess')
  const combined = combineAbortSignals([ctx?.fiber?.signal, options.signal])
  const parentSignal = combined.signal

  try {
    return await withScopedAbort(parentSignal, execTimeout, async (signal) => {
      if (typeof subprocess?.spawn === 'function') {
        const executable =
          typeof subprocess.resolveExecutable === 'function'
            ? await subprocess.resolveExecutable(cmd, undefined, signal)
            : cmd
        const handle = subprocess.spawn({
          argv: [executable, ...args],
          cwd,
          env,
          stdio: {
            stdin: 'ignore',
            stdout: { maxBytes: MAX_OUTPUT_BYTES },
            stderr: { maxBytes: MAX_OUTPUT_BYTES },
          },
          graceMs: 5000,
          signal,
        })
        const outcome = await handle.done
        const exitCode = Number(outcome?.exitCode ?? (outcome?.signal ? 128 : 0))
        const stdout = String(handle?.collected?.stdout?.readFrom?.(0)?.text ?? outcome?.stdout ?? '')
        const stderr = String(handle?.collected?.stderr?.readFrom?.(0)?.text ?? outcome?.stderr ?? '')
        return {
          ok: exitCode === 0,
          code: exitCode === 0 ? 'OK' : 'NON_ZERO_EXIT',
          stdout,
          stderr,
          exitCode,
        }
      }

      const { stdout, stderr } = await execFileAsync(cmd, args, {
        cwd: isolatedHome,
        env,
        signal,
        maxBuffer: MAX_OUTPUT_BYTES,
      })
      return { ok: true, code: 'OK', stdout: String(stdout), stderr: String(stderr), exitCode: 0 }
    })
  } catch (e) {
    const code = isAbortCancellation(e, parentSignal)
      ? 'CANCELLED'
      : e?.name === 'AbortError' || e?.name === 'TimeoutError'
        ? 'TIMED_OUT'
        : 'EXEC_FAILED'
    return {
      ok: false,
      code,
      stdout: String(e?.stdout ?? ''),
      stderr: String(e?.stderr ?? toErrorMessage(e)),
      exitCode: typeof e?.code === 'number' ? e.code : -1,
    }
  } finally {
    combined.dispose()
    await rm(isolatedHome, { recursive: true, force: true })
  }
}
