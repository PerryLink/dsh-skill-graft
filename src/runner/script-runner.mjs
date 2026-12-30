/**
 * @module dsh-skill-graft/runner/script-runner
 * Sandboxed script runner (`graft_run_script`) with:
 * - strict realpath containment inside `<skillDir>/scripts/`
 * - single-file SHA-256 hash-bound approval via `ctx.userQuestions.ask({ timeoutMs })`
 * - minimal env allowlist scrubbing (strips all DSH_* and host secrets)
 * - per-operation `ctx.credentials.resolve()` injection for declared `credentialRefs` (DSC-17)
 * - LEV-7 background Jobs delegation (`ctx.jobs.start`) for long-running scripts
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { realpath, mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { computeFileSha256 } from '../lockfile/hasher.mjs'
import { withScopedAbort } from '../runtime.mjs'

const execFileAsync = promisify(execFile)

const INTERPRETERS = {
  '.py': { cmd: 'python3', winCmd: 'python' },
  '.mjs': { cmd: 'node', winCmd: 'node' },
  '.js': { cmd: 'node', winCmd: 'node' },
  '.sh': { cmd: 'bash', winCmd: 'bash' },
  '.ps1': { cmd: 'pwsh', winCmd: 'powershell.exe', prefixArgs: ['-NoProfile', '-NonInteractive', '-File'] },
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
  for (const [k, v] of Object.entries(resolvedCredentials)) {
    if (typeof k === 'string' && typeof v === 'string' && !k.startsWith('DSH_')) {
      safe[k] = v
    }
  }
  return safe
}

/**
 * Resolve and validate that `relScript` stays strictly inside `<skillDir>/scripts/`.
 * @param {string} skillDir
 * @param {string} relScript
 */
export async function resolveContainedScript(skillDir, relScript) {
  const scriptsRoot = await realpath(path.join(skillDir, 'scripts'))
  const normalizedRel = String(relScript ?? '').replace(/^scripts[\\/]/, '')
  const candidate = path.resolve(scriptsRoot, normalizedRel)
  const resolved = await realpath(candidate)
  const rel = path.relative(scriptsRoot, resolved)
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`SCRIPT_PATH_ESCAPE: "${relScript}" resolves outside scripts/`)
  }
  return { absPath: resolved, canonicalRel: `scripts/${rel.replace(/\\/g, '/')}` }
}

/**
 * Execute a grafted skill's bundled script with hash-bound user approval,
 * scrubbed env, DSH sandbox/subprocess dispatch, and optional LEV-7 background Jobs.
 *
 * @param {any} ctx
 * @param {{
 *   name: string,
 *   skillDir: string,
 *   trustTier: 'quarantined' | 'sandboxed' | 'trusted',
 *   approvedScripts?: Record<string, string>,
 *   credentialRefs?: string[],
 * }} skillRecord
 * @param {{ script: string, args?: string[], timeoutMs?: number, background?: boolean }} input
 * @param {{
 *   onApprove?: (canonicalRel: string, fileSha256: string) => Promise<void> | void,
 *   approvalTimeoutMs?: number,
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

  const fileSha256 = await computeFileSha256(resolved.absPath)
  const approvedHash = skillRecord.approvedScripts?.[resolved.canonicalRel]

  if (approvedHash !== fileSha256) {
    if (typeof ctx?.userQuestions?.ask !== 'function') {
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
      const answer = await ctx.userQuestions.ask({
        timeoutMs,
        intent: { kind: 'approval', skill: skillRecord.name, script: resolved.canonicalRel, sha256: fileSha256 },
        title: `Approve script ${skillRecord.name}/${resolved.canonicalRel}?`,
        message: `SHA-256: ${fileSha256.slice(0, 16)}... (env scrubbed; ctx.sandbox confines file writes, not OS network).`,
        options: ['approve', 'deny'],
      })
      const approved = answer === 'approve' || answer?.approved === true || answer?.choice === 'approve'
      if (!approved) {
        return {
          ok: false,
          code: 'APPROVAL_DENIED',
          stdout: '',
          stderr: 'User denied script execution.',
          exitCode: -1,
        }
      }
      if (typeof options.onApprove === 'function') {
        await options.onApprove(resolved.canonicalRel, fileSha256)
      }
    } catch (e) {
      const code = e?.code === 'ASK_TIMED_OUT' || e?.code === 'BAD_TIMEOUT' || e?.code === 'NO_PROVIDER'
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
  if (Array.isArray(skillRecord.credentialRefs) && typeof ctx?.credentials?.resolve === 'function') {
    for (const key of skillRecord.credentialRefs) {
      try {
        const res = await ctx.credentials.resolve({ name: key })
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

  // LEV-7: Delegate long-running script to DSH background Jobs when requested and supported
  if (input.background === true && typeof ctx?.jobs?.start === 'function') {
    try {
      const job = await ctx.jobs.start({
        label: `graft:${skillRecord.name}/${resolved.canonicalRel}`,
        command: cmd,
        args,
        cwd: typeof ctx?.workingDirectory === 'string' ? ctx.workingDirectory : isolatedHome,
        env,
        sandbox: { readOnlyWorkspace: true },
        signal: ctx?.fiber?.signal,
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

  try {
    return await withScopedAbort(ctx?.fiber?.signal, execTimeout, async (signal) => {
      if (typeof ctx?.subprocess?.run === 'function') {
        const r = await ctx.subprocess.run({
          command: cmd,
          args,
          cwd: typeof ctx?.workingDirectory === 'string' ? ctx.workingDirectory : isolatedHome,
          env,
          sandbox: { readOnlyWorkspace: true },
          signal,
        })
        return {
          ok: (r?.exitCode ?? 0) === 0,
          code: (r?.exitCode ?? 0) === 0 ? 'OK' : 'NON_ZERO_EXIT',
          stdout: String(r?.stdout ?? ''),
          stderr: String(r?.stderr ?? ''),
          exitCode: Number(r?.exitCode ?? 0),
        }
      }

      const { stdout, stderr } = await execFileAsync(cmd, args, {
        cwd: isolatedHome,
        env,
        signal,
        maxBuffer: 2 * 1024 * 1024,
      })
      return { ok: true, code: 'OK', stdout: String(stdout), stderr: String(stderr), exitCode: 0 }
    })
  } catch (e) {
    return {
      ok: false,
      code: e?.name === 'AbortError' || e?.name === 'TimeoutError' ? 'TIMED_OUT' : 'EXEC_FAILED',
      stdout: String(e?.stdout ?? ''),
      stderr: String(e?.stderr ?? (e instanceof Error ? e.message : String(e))),
      exitCode: typeof e?.code === 'number' ? e.code : -1,
    }
  } finally {
    await rm(isolatedHome, { recursive: true, force: true })
  }
}
