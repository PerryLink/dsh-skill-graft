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

  if (footerLines.length > 0) {
    adapted = `${adapted.trimEnd()}\n${footerLines.join('\n')}`
  }

  return {
    body: adapted,
    matchedAliases: matchedAliases.map((a) => a.foreign),
    unresolvedUserConfigs,
    hasArgumentsToken,
  }
}
