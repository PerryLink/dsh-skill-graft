/**
 * @module dsh-skill-graft/commands
 * `/graft` slash command router (`add`, `audit`, `list`, `remove`, `trust`, `graduate`).
 */

/**
 * Execute a `/graft <subcommand> [args...]` invocation against the skillGraft service.
 * @param {any} service
 * @param {string} rawArgs
 */
export async function handleGraftCommand(service, rawArgs) {
  const tokens = String(rawArgs ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const sub = (tokens[0] || 'list').toLowerCase()
  const rest = tokens.slice(1)

  if (sub === 'add') {
    const spec = rest[0]
    if (!spec) {
      return 'Usage: /graft add <owner/repo[/path][@ref] | skills.sh:... | clawhub:... | local:/path>'
    }
    const res = await service.add(spec)
    if (!res.ok) {
      return `Add failed (${res.code || 'ERROR'}): ${res.error?.message || 'blocked by security gate'}`
    }
    const admittedNames = (res.admitted ?? []).map((a) => `${a.name} [${a.record.trustTier}]`)
    const blockedCount = (res.blocked ?? []).length
    const summary = admittedNames.length > 0 ? admittedNames.join(', ') : 'none'
    return `Admitted (${admittedNames.length}): ${summary}${blockedCount > 0 ? ` | Blocked: ${blockedCount}` : ''}`
  }

  if (sub === 'list') {
    const skills = await service.list()
    if (skills.length === 0) return 'No grafted skills registered.'
    const lines = skills.map(
      (s) =>
        `- ${s.name} [${s.metadata.trustTier}] (${s.metadata.archetype}${s.metadata.chunked ? ', chunked' : ''})`,
    )
    return `Grafted skills (${skills.length}):\n${lines.join('\n')}`
  }

  if (sub === 'audit') {
    const dir = rest[0]
    if (!dir) return 'Usage: /graft audit <local-skill-dir> [sourceType]'
    const res = await service.auditDirectory(dir, { sourceType: rest[1] || 'local' })
    return `Audit ${res.ok ? 'PASS' : 'BLOCKED'} | grade=${res.securityGrade} | tier=${res.recommendedTier} | errors=${res.counts.error} | warnings=${res.counts.warning}`
  }

  if (sub === 'trust') {
    const [skillName, tier] = rest
    if (!skillName || !['quarantined', 'sandboxed', 'trusted'].includes(tier)) {
      return 'Usage: /graft trust <skill-name> <quarantined|sandboxed|trusted>'
    }
    await service.setTrustTier(skillName, tier)
    return `Updated trust tier for "${skillName}" -> ${tier} (volatile hot-update applied).`
  }

  if (sub === 'remove') {
    const skillName = rest[0]
    if (!skillName) return 'Usage: /graft remove <skill-name>'
    const res = await service.removeEntry(skillName)
    return res.ok ? `Removed grafted skill "${skillName}".` : `Error: ${res.error.message}`
  }

  if (sub === 'graduate') {
    const [skillName, outDir] = rest
    if (!skillName || !outDir) return 'Usage: /graft graduate <skill-name> <output-dir>'
    const res = await service.graduate(skillName, outDir)
    return res.ok
      ? `Graduated "${skillName}" -> native bundle "${res.packageName}" at ${res.outputDir} (tool: ${res.toolName}).`
      : `Error: ${res.error?.message || res.code}`
  }

  return 'Usage: /graft <add <spec> | list | audit <dir> | trust <name> <tier> | remove <name> | graduate <name> <outDir>>'
}
