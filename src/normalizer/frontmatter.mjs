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
    for (const line of fmLines) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      // Skip nested YAML lines in flat extractor but record parent presence
      if (/^\s+/.test(line)) continue
      const colonIdx = trimmed.indexOf(':')
      if (colonIdx <= 0) continue
      const key = trimmed.slice(0, colonIdx).trim()
      const val = stripQuotes(trimmed.slice(colonIdx + 1))
      fields[key] = val
    }
  }

  const rawName = fields.name || options.fallbackName || 'external-skill'
  const name = toKebabCase(rawName, toKebabCase(options.fallbackName || 'external-skill'))

  const whenToUse = fields.whenToUse || fields.when_to_use || fields['when-to-use'] || ''
  let description = fields.description || ''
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
  for (const key of Object.keys(fields)) {
    if (DROPPED_HOST_FIELDS.has(key)) {
      droppedFields.push(key)
    }
  }

  const globs = fields.globs
    ? fields.globs
        .split(',')
        .map((g) => g.trim())
        .filter(Boolean)
    : []

  const contextFork = fields.context === 'fork'
  const disallowedTools = fields['disallowed-tools']
    ? fields['disallowed-tools']
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : []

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
    rawFields: fields,
    isMdc: Boolean(options.isMdc),
  }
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
