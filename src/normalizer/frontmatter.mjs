/**
 * @module dsh-skill-graft/normalizer/frontmatter
 * Lenient frontmatter parser supporting SKILL.md YAML and Cursor .mdc rules,
 * kebab-case ID normalization, transparent droppedFields reporting, and 6-archetype classification.
 */

const DROPPED_HOST_FIELDS = new Set([
  'hooks',
  'monitors',
  'model',
  'effort',
  'bin',
  'workflows',
  'lspServers',
  'allowed-tools',
  'allowedTools',
])

export const DROPPED_FIELD_SEVERITY = Object.freeze({
  hooks: 'critical',
  monitors: 'critical',
  bin: 'critical',
  workflows: 'critical',
  'allowed-tools': 'warning',
  allowedTools: 'warning',
  lspServers: 'warning',
  model: 'info',
  effort: 'info',
})

export const DROPPED_FIELD_HINTS = Object.freeze({
  hooks: 'Host hooks are not executed by dsh-skill-graft; compile via dsh-agent-bridge / dsh-permission-rules.',
  monitors: 'Background monitors are host-specific and omitted during static grafting.',
  bin: 'Bundled host binaries are excluded for supply-chain safety; port to sandboxed scripts/ or native plugin.',
  workflows: 'Host workflow orchestration is omitted; invoke steps explicitly in DSH.',
  'allowed-tools': 'Tool allowlists are advisory in external hosts; enforce restrictions via dsh-permission-rules.',
  allowedTools: 'Tool allowlists are advisory in external hosts; enforce restrictions via dsh-permission-rules.',
  lspServers: 'LSP server mappings are omitted by skill graft; configure via dsh-lsp or dsh-desk-migrate Doctor.',
  model: 'Host model preference is ignored; DSH uses the active session model.',
  effort: 'Host reasoning effort hint is ignored; DSH uses the active session setting.',
})

export function toKebabCase(raw, fallback = 'unnamed-skill') {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 64)
    .replace(/-+$/g, '')
  return cleaned.length > 0 ? cleaned : fallback
}

function parseBool(value, defaultVal) {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase()
    if (['true', 'yes', 'on', '1'].includes(v)) return true
    if (['false', 'no', 'off', '0'].includes(v)) return false
  }
  return defaultVal
}

function stripQuotes(val) {
  const trimmed = val.trim()
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

/**
 * Parse YAML-like or Cursor .mdc frontmatter without failing on unquoted globs.
 * @param {string} rawMarkdown
 * @param {{ fallbackName?: string, isMdc?: boolean }} [options]
 */
export function parseSkillDocument(rawMarkdown, options = {}) {
  const text = String(rawMarkdown ?? '').replace(/\r\n/g, '\n')
  const match = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)

  const fields = {}
  let body = text

  if (match) {
    const fmLines = match[1].split('\n')
    body = match[2] ?? ''
    for (let i = 0; i < fmLines.length; i++) {
      const line = fmLines[i]
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      if (/^\s+/.test(line)) continue
      const colonIdx = trimmed.indexOf(':')
      if (colonIdx <= 0) continue
      const key = trimmed.slice(0, colonIdx).trim()
      const rawVal = trimmed.slice(colonIdx + 1).trim()

      // Support YAML block scalars (`|` / `>`) and indented `- item` lists
      if (rawVal === '' || rawVal === '|' || rawVal === '>' || rawVal === '|-' || rawVal === '>-') {
        const listItems = []
        const scalarLines = []
        let j = i + 1
        while (j < fmLines.length) {
          const next = fmLines[j]
          if (next.trim() === '') {
            scalarLines.push('')
            j++
            continue
          }
          if (!/^\s+/.test(next)) break
          const itemMatch = next.match(/^\s+-\s+(.*)$/)
          if (itemMatch && rawVal === '') {
            listItems.push(stripQuotes(itemMatch[1]))
          } else {
            scalarLines.push(next.trim())
          }
          j++
        }
        i = j - 1
        if (listItems.length > 0) {
          fields[key] = listItems
        } else if (scalarLines.length > 0) {
          const joiner = rawVal.startsWith('|') ? '\n' : ' '
          fields[key] = scalarLines.join(joiner).trim()
        } else {
          fields[key] = ''
        }
        continue
      }

      // Support inline YAML arrays like `[Bash, Write]`
      if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
        fields[key] = rawVal
          .slice(1, -1)
          .split(',')
          .map((s) => stripQuotes(s))
          .filter(Boolean)
        continue
      }

      fields[key] = stripQuotes(rawVal)
    }
  }

  const strField = (v) => (Array.isArray(v) ? v.join(', ') : String(v ?? ''))
  const listField = (v, splitRe = /,/) => {
    if (!v) return []
    if (Array.isArray(v)) return v.map((s) => String(s).trim()).filter(Boolean)
    return String(v)
      .split(splitRe)
      .map((s) => stripQuotes(s))
      .filter(Boolean)
  }

  const rawName = strField(fields.name) || options.fallbackName || 'external-skill'
  const name = toKebabCase(rawName, toKebabCase(options.fallbackName || 'external-skill'))

  const whenToUse = strField(fields.whenToUse || fields.when_to_use || fields['when-to-use'])
  let description = strField(fields.description)
  if (whenToUse && !description.includes(whenToUse)) {
    description = description ? `${description} (When to use: ${whenToUse})` : whenToUse
  }
  if (!description) {
    const firstLine = body
      .split('\n')
      .map((l) => l.replace(/^#+\s*/, '').trim())
      .find(Boolean)
    description = firstLine || `External skill ${name}`
  }
  description = description.replace(/\s+/g, ' ').trim().slice(0, 500)

  const disableModel = parseBool(fields['disable-model-invocation'], false)
  const userInvocable = parseBool(fields['user-invocable'], true)
  const modelInvocable = !disableModel

  const droppedFields = []
  const droppedFieldDetails = []
  for (const key of Object.keys(fields)) {
    if (DROPPED_HOST_FIELDS.has(key)) {
      droppedFields.push(key)
      droppedFieldDetails.push({
        field: key,
        severity: DROPPED_FIELD_SEVERITY[key] || 'info',
        hint: DROPPED_FIELD_HINTS[key] || 'Host-specific field omitted during grafting.',
      })
    }
  }

  const globs = listField(fields.globs, /,/)

  const contextFork = strField(fields.context) === 'fork'
  const disallowedTools = listField(fields['disallowed-tools'] ?? fields.disallowedTools, /[,\s]+/)

  return {
    name,
    originalName: rawName,
    description,
    body: body.trim(),
    invocation: { modelInvocable, userInvocable },
    globs,
    alwaysApply: parseBool(fields.alwaysApply, false),
    contextFork,
    agentHint: fields.agent || null,
    disallowedTools,
    droppedFields,
    droppedFieldDetails,
    rawFields: fields,
    isMdc: Boolean(options.isMdc),
  }
}

/**
 * v0.2.0 public alias for the frontmatter parser.
 * @param {string} rawMarkdown
 * @param {{ fallbackName?: string, isMdc?: boolean }} [options]
 */
export function parseSkillFrontmatter(rawMarkdown, options = {}) {
  return parseSkillDocument(rawMarkdown, options)
}

/**
 * Classify an external skill into one of the 6 DSH 0.4.x native routing archetypes.
 * @param {ReturnType<typeof parseSkillDocument>} parsed
 * @param {{ hasScripts?: boolean, hasMcp?: boolean, hasEnvRequirements?: boolean }} [assets]
 */
export function classifySkillArchetype(parsed, assets = {}) {
  if (parsed.isMdc || parsed.globs.length > 0 || parsed.alwaysApply) {
    return 'passive-rule'
  }
  if (parsed.contextFork || parsed.agentHint === 'Explore' || parsed.agentHint === 'Plan') {
    return 'forked-analysis'
  }
  if (assets.hasScripts) {
    return 'script-automation'
  }
  if (assets.hasMcp || assets.hasEnvRequirements || /\$\{user_config\.[^}]+\}/.test(parsed.body)) {
    return 'api-mcp-integration'
  }
  if (/\$ARGUMENTS\b/.test(parsed.body)) {
    return 'interactive-approval'
  }
  return 'long-sop'
}
