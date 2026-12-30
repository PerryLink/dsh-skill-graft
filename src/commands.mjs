/**
 * @module dsh-skill-graft/commands
 * `/graft` slash command router (`add`, `audit`, `list`, `info`, `update`, `deactivate`, `remove`, `trust`, `gc`, `graduate`)
 * with quote-aware argument tokenization for Windows/POSIX paths containing spaces.
 */

/**
 * Split a slash-command argument string honoring `"..."` and `'...'` quoted tokens.
 * @param {string} rawArgs
 * @returns {string[]}
 */
export function tokenizeCommandArgs(rawArgs) {
  const input = String(rawArgs ?? '').trim()
  const tokens = []
  let current = ''
  let quote = null

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (quote) {
      if (ch === quote) {
        quote = null
      } else {
        current += ch
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current)
        current = ''
      }
      continue
    }
    current += ch
  }
  if (current.length > 0) tokens.push(current)
  return tokens
}

/**
 * Execute a `/graft <subcommand> [args...]` invocation against the skillGraft service.
 * @param {any} service
 * @param {string} rawArgs
 */
export async function handleGraftCommand(service, rawArgs) {
  const tokens = tokenizeCommandArgs(rawArgs)
  const sub = (tokens[0] || 'list').toLowerCase()
  const rest = tokens.slice(1)

  if (sub === 'add') {
    const spec = rest[0]
    if (!spec) {
      return 'Usage: /graft add "<owner/repo[/path][@ref] | skills.sh:... | clawhub:... | local:/path>"'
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

  if (sub === 'info') {
    const skillName = rest[0]
    if (!skillName) return 'Usage: /graft info <skill-name>'
    const detail = typeof service.info === 'function' ? await service.info(skillName) : null
    if (!detail || !detail.ok) {
      return `Error: ${detail?.error?.message || `Skill "${skillName}" not found.`}`
    }
    const d = detail.data
    const lines = [
      `Skill: ${d.name} [${d.trustTier}] (${d.archetype})`,
      `Source: ${d.sourceType} -> ${d.source || d.skillDir}`,
      `Chunked: ${d.chunked ? `yes (${d.totalChars} chars)` : `no (${d.totalChars} chars)`}`,
      `Disallowed tools: ${d.disallowedTools.length > 0 ? d.disallowedTools.join(', ') : 'none'}`,
      `Approved scripts: ${Object.keys(d.approvedScripts ?? {}).length}`,
      `Dropped fields: ${
        Array.isArray(d.droppedFieldDetails) && d.droppedFieldDetails.length > 0
          ? d.droppedFieldDetails.map((f) => `${f.field}[${f.severity}]`).join(', ')
          : d.droppedFields.length > 0
            ? d.droppedFields.join(', ')
            : 'none'
      }`,
      ...(d.runtimeLint
        ? [
            `Runtime lint: windows=${d.runtimeLint.windowsPortability}, ptcTimeoutRisk=${d.runtimeLint.hasPtcTimeoutRisk ? 'yes' : 'no'} (${d.runtimeLint.findings?.length ?? 0} finding(s))`,
          ]
        : []),
      `7d telemetry: ${d.telemetry.invokes7d} invoke(s), ${d.telemetry.scripts7d} script run(s)`,
    ]
    if (d.diagnostic) lines.push(`Diagnostic: ${d.diagnostic.code} — ${d.diagnostic.message}`)
    return lines.join('\n')
  }

  if (sub === 'mcp') {
    const uri = rest[0]
    if (!uri) {
      return 'Usage: /graft mcp "<skill://server/skill-name>"'
    }
    if (typeof service.importMcpSkill !== 'function') {
      return 'Error: MCP skill import is not supported by this service instance.'
    }
    const res = await service.importMcpSkill(uri)
    if (!res.ok) {
      return `Add failed (${res.code || 'ERROR'}): ${res.error?.message || 'MCP skill import failed'}`
    }
    const admittedNames = (res.admitted ?? []).map((a) => `${a.name} [${a.record.trustTier}]`)
    return `Admitted MCP skill (${admittedNames.length}): ${admittedNames.join(', ')}`
  }

  if (sub === 'update') {
    const skillName = rest[0]
    if (typeof service.update !== 'function') {
      return 'Error: update is not supported by this service instance.'
    }
    const res = await service.update(skillName)
    if (!res.ok) return `Error: ${res.error?.message || 'update failed'}`
    const updated = res.data.updated ?? []
    const failed = res.data.failed ?? []
    return `Updated (${updated.length}): ${updated.length > 0 ? updated.join(', ') : 'none'}${failed.length > 0 ? ` | Failed (${failed.length}): ${failed.join(', ')}` : ''}`
  }

  if (sub === 'deactivate') {
    const skillName = rest[0]
    if (typeof service.deactivateGuard === 'function') {
      const count = service.deactivateGuard(skillName)
      return skillName
        ? `Released tools.guard for "${skillName}" (${count} scope(s) updated).`
        : `Cleared active tools.guard restrictions (${count} entry/entries removed).`
    }
    return 'Error: deactivateGuard is not supported by this service instance.'
  }

  if (sub === 'audit') {
    const dir = rest[0]
    if (!dir) return 'Usage: /graft audit "<local-skill-dir>" [sourceType]'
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

  if (sub === 'gc') {
    if (typeof service.gc !== 'function') {
      return 'Error: gc is not supported by this service instance.'
    }
    const dryRun = rest.includes('--dry-run')
    const res = await service.gc({ dryRun })
    if (!res.ok) return `Error: ${res.error?.message || 'gc failed'}`
    const kb = (res.freedBytes / 1024).toFixed(1)
    return dryRun
      ? `GC dry-run: would remove ${res.removedCount} orphan store dir(s) (~${kb} KB), keeping ${res.keptCount} referenced.`
      : `GC complete: removed ${res.removedCount} orphan store dir(s) (~${kb} KB freed), kept ${res.keptCount} referenced.`
  }

  if (sub === 'graduate') {
    const maskGrafted = rest.includes('--mask')
    const positional = rest.filter((t) => t !== '--mask')
    const [skillName, outDir] = positional
    if (!skillName || !outDir) return 'Usage: /graft graduate <skill-name> "<output-dir>" [--mask]'
    const res = await service.graduate(skillName, outDir, { maskGrafted })
    return res.ok
      ? `Graduated "${skillName}" -> native bundle "${res.packageName}" at ${res.outputDir} (tool: ${res.toolName}, scripts: ${(res.copiedScripts ?? []).length}${res.masked ? ', masked' : ''}).`
      : `Error: ${res.error?.message || res.code}`
  }

  return 'Usage: /graft <add <spec> | mcp <skill://uri> | list | info <name> | update [name] | deactivate [name] | audit <dir> | trust <name> <tier> | remove <name> | gc [--dry-run] | graduate <name> <outDir> [--mask]>'
}
