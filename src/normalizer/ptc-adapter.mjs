/**
 * @module dsh-skill-graft/normalizer/ptc-adapter
 * Deterministic variable expansion and PTC/native tool-alias compatibility footer generator.
 * Pure & byte-stable (zero timestamps or random IDs) to preserve DSH KV-cache prefix stability.
 */

const FOREIGN_TOOL_ALIASES = [
  {
    pattern: /\b(?:Bash|Shell|Terminal)\b/,
    foreign: 'Bash / Shell',
    ptc: 'await tools.bash({ command, description })',
    native: 'bash',
  },
  {
    pattern: /\b(?:Read|View)\b/,
    foreign: 'Read / View',
    ptc: 'await tools.str_replace_editor({ command: "view", path })',
    native: 'str_replace_editor',
  },
  {
    pattern: /\b(?:Edit|MultiEdit|Write)\b/,
    foreign: 'Edit / Write',
    ptc: 'await tools.str_replace_editor({ command: "str_replace" | "create", path })',
    native: 'str_replace_editor',
  },
  {
    pattern: /\b(?:Grep|Glob)\b/,
    foreign: 'Grep / Glob',
    ptc: 'await tools.bash({ command: "rg ..." })',
    native: 'bash (rg / fd)',
  },
  {
    pattern: /\bWebFetch\b/,
    foreign: 'WebFetch',
    ptc: 'await tools.web_fetch({ url })',
    native: 'web_fetch',
  },
  {
    pattern: /\bWebSearch\b/,
    foreign: 'WebSearch',
    ptc: 'await tools.web_search({ query })',
    native: 'web_search',
  },
  {
    pattern: /\bTodoWrite\b/,
    foreign: 'TodoWrite',
    ptc: 'await tools.todo_write(...)',
    native: 'todo_write',
  },
]

const WINDOWS_POSIX_PATTERNS = [
  {
    id: 'posix-rm-rf',
    pattern: /\brm\s+-[a-zA-Z]*[rf][a-zA-Z]*\b/,
    label: '`rm -rf`',
    suggestion: 'Use PowerShell `Remove-Item -Recurse -Force` or Node `fs.rmSync(p, { recursive: true, force: true })`.',
  },
  {
    id: 'posix-tmp-path',
    pattern: /(?:^|[\s"'(=])\/tmp\/[^\s"']*/,
    label: '`/tmp/...` path',
    suggestion: 'Use `os.tmpdir()` or `$env:TEMP` instead of hardcoded `/tmp/`.',
  },
  {
    id: 'posix-sed-awk-grep',
    pattern: /\b(?:sed\s+-i|awk\s+['"]|grep\s+-[A-Za-z]*E)\b/,
    label: 'POSIX `sed -i` / `awk` / `grep -E`',
    suggestion: 'Prefer `rg` (ripgrep) or a small Node.js script for cross-platform Windows compatibility.',
  },
  {
    id: 'posix-heredoc',
    pattern: /<<-?\s*['"]?[A-Za-z_][A-Za-z0-9_]*['"]?/,
    label: 'POSIX heredoc (`<< EOF`)',
    suggestion: 'Use PowerShell here-strings `@\'...\'@` or `str_replace_editor` instead of POSIX heredocs on Windows.',
  },
  {
    id: 'posix-chmod-shebang',
    pattern: /(?:\bchmod\s+\+x\b|^#!\/bin\/(?:ba)?sh\b)/m,
    label: '`chmod +x` / `#!/bin/bash`',
    suggestion: 'Invoke scripts explicitly via `node` / `python` / `pwsh` rather than relying on POSIX execute bits.',
  },
  {
    id: 'posix-export-var',
    pattern: /(?:^|\n)\s*export\s+[A-Za-z_][A-Za-z0-9_]*=/,
    label: 'POSIX `export VAR=...`',
    suggestion: 'Use PowerShell `$env:VAR = "..."` or pass env vars via `graft_run_script`.',
  },
]

const PTC_EXEC_RE = /\b(?:run_code|graft_run_script)\b/i
const INTERACTIVE_ASK_RE = /\b(?:ask_user_question|askUserQuestion|wait for user confirmation|prompt the user before)\b/i

/**
 * Pure, deterministic preflight linter checking DSH 0.4.1 `run_code` 120s interactive timeout traps
 * and Windows POSIX-only shell idioms.
 *
 * @param {string} body
 * @param {{ hasScripts?: boolean, ptcMode?: boolean, archetype?: string }} [options]
 */
export function lintSkillRuntimeCompatibility(body, options = {}) {
  const text = String(body ?? '')
  const findings = []

  const hasPtcExec = Boolean(options.hasScripts) || options.archetype === 'script-automation' || PTC_EXEC_RE.test(text)
  const hasInteractiveAsk = INTERACTIVE_ASK_RE.test(text)
  const hasPtcTimeoutRisk = hasPtcExec && hasInteractiveAsk

  if (hasPtcTimeoutRisk) {
    findings.push({
      code: 'PTC_INTERACTIVE_TIMEOUT_RISK',
      severity: 'warning',
      message:
        'Skill combines script/PTC execution with interactive user prompts. Never nest `ask_user_question` inside `run_code` (DSH 0.4.1 hard 120s timeout aborts pending user input); split into Step 1 ask -> Step 2 execute.',
    })
  }

  const posixHits = []
  for (const rule of WINDOWS_POSIX_PATTERNS) {
    if (rule.pattern.test(text)) {
      posixHits.push(rule)
      findings.push({
        code: 'WINDOWS_POSIX_SHELL_IDIOM',
        severity: 'warning',
        ruleId: rule.id,
        message: `Detected ${rule.label}: ${rule.suggestion}`,
      })
    }
  }

  const windowsPortability =
    posixHits.length === 0 ? 'clean' : posixHits.length >= 3 ? 'posix-only' : 'needs-shim'

  return {
    findings,
    windowsPortability,
    hasPtcTimeoutRisk,
  }
}

/**
 * Expand Claude/plugin inline template variables and append a deterministic DSH 0.4.x
 * tool compatibility footer when foreign tool names or unresolved placeholders are detected.
 *
 * @param {string} body
 * @param {{
 *   skillDir: string,
 *   projectDir?: string,
 *   ptcMode?: boolean,
 *   hasScripts?: boolean,
 *   archetype?: string,
 *   droppedFields?: string[]
 * }} options
 */
export function adaptSkillBodyForDsh(body, options) {
  const skillDir = String(options.skillDir ?? '').replace(/\\/g, '/')
  const projectDir = String(options.projectDir ?? '.').replace(/\\/g, '/')
  const ptcMode = Boolean(options.ptcMode)

  let adapted = String(body ?? '')
    .replace(/\$\{CLAUDE_SKILL_DIR\}/g, skillDir)
    .replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, skillDir)
    .replace(/\$\{CLAUDE_PROJECT_DIR\}/g, projectDir)

  const unresolvedUserConfigs = [...new Set([...adapted.matchAll(/\$\{user_config\.([A-Za-z0-9_.-]+)\}/g)].map((m) => m[1]))]
  const hasArgumentsToken = /\$ARGUMENTS\b/.test(adapted)
  const runtimeLint = lintSkillRuntimeCompatibility(adapted, {
    hasScripts: options.hasScripts,
    ptcMode,
    archetype: options.archetype,
  })

  const matchedAliases = FOREIGN_TOOL_ALIASES.filter((a) => a.pattern.test(adapted))
  const footerLines = []

  if (matchedAliases.length > 0 || options.hasScripts) {
    footerLines.push('', '## DSH 0.4.x Runtime Adaptation')
    footerLines.push(
      ptcMode
        ? '- Session mode: **PTC (`run_code`)** — call DSH tools via TypeScript SDK inside `run_code`:'
        : '- Session mode: **Native tools** — map foreign tool references as follows:',
    )
    for (const alias of matchedAliases) {
      footerLines.push(`  - \`${alias.foreign}\` -> \`${ptcMode ? alias.ptc : alias.native}\``)
    }
    if (options.hasScripts) {
      footerLines.push(
        ptcMode
          ? '  - Bundled `scripts/` -> `await tools.graft_run_script({ skill, script, args })` (sandboxed)'
          : '  - Bundled `scripts/` -> use `graft_run_script` (sandboxed)',
      )
    }
  }

  if (unresolvedUserConfigs.length > 0) {
    footerLines.push(
      `- Required user config keys (resolve via \`ctx.credentials\` or ask user): ${unresolvedUserConfigs.join(', ')}`,
    )
  }
  if (hasArgumentsToken) {
    footerLines.push('- Unbound `$ARGUMENTS` token detected: ask user for explicit arguments before executing.')
  }
  if (Array.isArray(options.droppedFields) && options.droppedFields.length > 0) {
    footerLines.push(`- Dropped host-specific frontmatter fields: ${options.droppedFields.join(', ')}`)
  }
  if (runtimeLint.findings.length > 0) {
    if (footerLines.length === 0) {
      footerLines.push('', '## DSH 0.4.x Runtime Adaptation')
    }
    for (const f of runtimeLint.findings) {
      footerLines.push(`- [${f.code}] ${f.message}`)
    }
  }

  if (footerLines.length > 0) {
    adapted = `${adapted.trimEnd()}\n${footerLines.join('\n')}`
  }

  return {
    body: adapted,
    matchedAliases: matchedAliases.map((a) => a.foreign),
    unresolvedUserConfigs,
    hasArgumentsToken,
    runtimeLint,
  }
}
