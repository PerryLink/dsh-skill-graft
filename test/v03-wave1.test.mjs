import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import {
  inspectClaudePluginBundle,
  scanLocalAgentRoots,
  discoverTraeRules,
  discoverWindsurfRules,
} from '../src/importers/local-agents.mjs'
import {
  isMcpSkillResource,
  discoverMcpSkills,
  fetchMcpSkillDocument,
  materializeMcpSkillToStore,
} from '../src/importers/mcp-skills.mjs'
import {
  parseSkillDocument,
  DROPPED_FIELD_SEVERITY,
} from '../src/normalizer/frontmatter.mjs'
import {
  lintSkillRuntimeCompatibility,
  adaptSkillBodyForDsh,
} from '../src/normalizer/ptc-adapter.mjs'
import { apply, handleGraftCommand } from '../src/index.mjs'

async function withTempDir(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-skill-graft-v03-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('Wave 1.1: inspectClaudePluginBundle supports root plugin.json (Agent Plugins 1.0/1.1) and dual manifests', async () => {
  await withTempDir(async (tmp) => {
    const rootOnlyDir = path.join(tmp, 'agent-plugin-root')
    await mkdir(path.join(rootOnlyDir, 'skills', 'demo-skill'), { recursive: true })
    await mkdir(path.join(rootOnlyDir, 'agents'), { recursive: true })
    await writeFile(
      path.join(rootOnlyDir, 'plugin.json'),
      JSON.stringify({ name: 'acme-agent-plugin', mcpServers: { docs: { command: 'npx' } } }),
      'utf8',
    )
    await writeFile(
      path.join(rootOnlyDir, 'skills', 'demo-skill', 'SKILL.md'),
      '---\nname: demo-skill\ndescription: Root plugin skill\n---\nHello world',
      'utf8',
    )

    const inspected = await inspectClaudePluginBundle(rootOnlyDir)
    assert.equal(inspected.pluginName, 'acme-agent-plugin')
    assert.equal(inspected.manifestFormat, 'agent-plugin-v1')
    assert.equal(inspected.skills.length, 1)
    assert.equal(inspected.skills[0].sourceType, 'agent-plugin-v1')
    assert.equal(inspected.hasMcp, true)
    assert.equal(inspected.hasAgents, true)
    assert.equal(inspected.hasHooks, false)

    // Dual manifest case
    await mkdir(path.join(rootOnlyDir, '.claude-plugin'), { recursive: true })
    await writeFile(
      path.join(rootOnlyDir, '.claude-plugin', 'plugin.json'),
      JSON.stringify({ name: 'claude-override-name' }),
      'utf8',
    )
    const dual = await inspectClaudePluginBundle(rootOnlyDir)
    assert.equal(dual.manifestFormat, 'dual')
    assert.equal(dual.pluginName, 'claude-override-name')
  })
})

test('Wave 1.2: scanLocalAgentRoots discovers OpenCode/Qwen/Trae/Gemini/Pi skills and Trae/Windsurf rules', async () => {
  await withTempDir(async (tmp) => {
    const homeDir = path.join(tmp, 'home')
    const projectDir = path.join(tmp, 'proj')

    const skillDirs = [
      path.join(homeDir, '.opencode', 'skills', 'oc-skill'),
      path.join(projectDir, '.qwen', 'skills', 'qwen-skill'),
      path.join(projectDir, '.trae', 'skills', 'trae-skill'),
      path.join(homeDir, '.gemini', 'skills', 'gem-skill'),
      path.join(homeDir, '.pi', 'skills', 'pi-skill'),
    ]
    for (const dir of skillDirs) {
      await mkdir(dir, { recursive: true })
      await writeFile(path.join(dir, 'SKILL.md'), '---\ndescription: test\n---\nBody', 'utf8')
    }

    await mkdir(path.join(projectDir, '.trae', 'rules'), { recursive: true })
    await writeFile(path.join(projectDir, '.trae', 'rules', 'style.md'), '# Trae rule', 'utf8')
    await mkdir(path.join(projectDir, '.windsurf', 'rules'), { recursive: true })
    await writeFile(path.join(projectDir, '.windsurf', 'rules', 'ts.md'), '# Windsurf rule', 'utf8')
    await writeFile(path.join(projectDir, '.windsurfrules'), '# Legacy windsurf rule', 'utf8')

    const traeRules = await discoverTraeRules(projectDir)
    assert.equal(traeRules.length, 1)
    assert.equal(traeRules[0].sourceType, 'trae-rule')

    const wsRules = await discoverWindsurfRules(projectDir)
    assert.equal(wsRules.length, 2)
    assert.ok(wsRules.every((r) => r.sourceType === 'windsurf-rule'))

    const all = await scanLocalAgentRoots({ homeDir, projectDir })
    const types = new Set(all.map((item) => item.sourceType))
    for (const expected of [
      'opencode-local',
      'qwen-project',
      'trae-project',
      'gemini-local',
      'pi-local',
      'trae-rule',
      'windsurf-rule',
    ]) {
      assert.ok(types.has(expected), `Expected sourceType ${expected} to be discovered`)
    }
  })
})

test('Wave 1.3: Skills over MCP (skill://) discovery, fetch, security gate, and /graft mcp command', async () => {
  await withTempDir(async (tmp) => {
    const storeRoot = path.join(tmp, 'store')
    const lockfilePath = path.join(tmp, 'dsh-skills-lock.json')

    const mockMcp = {
      async listResources() {
        return {
          resources: [
            { uri: 'skill://acme/sql-tuner', name: 'sql-tuner', description: 'Tune SQL queries', mimeType: 'text/markdown' },
            { uri: 'file:///tmp/ignore.txt', name: 'ignore', mimeType: 'text/plain' },
            { uri: 'docs://guide/review.md', name: 'annotated-review', mimeType: 'text/markdown', annotations: { 'x-skill': true } },
          ],
        }
      },
      async readResource({ uri }) {
        if (uri === 'skill://acme/sql-tuner') {
          return {
            contents: [
              {
                uri,
                mimeType: 'text/markdown',
                text: '---\nname: sql-tuner\ndescription: Tune PostgreSQL queries safely\n---\nAlways run EXPLAIN ANALYZE first.',
              },
            ],
          }
        }
        throw new Error(`Unknown URI ${uri}`)
      },
    }

    assert.equal(isMcpSkillResource({ uri: 'skill://a/b' }), true)
    assert.equal(isMcpSkillResource({ uri: 'file:///a.md', mimeType: 'text/markdown' }), false)

    const discovered = await discoverMcpSkills(mockMcp, { serverName: 'acme' })
    assert.equal(discovered.length, 2)
    assert.equal(discovered[0].uri, 'skill://acme/sql-tuner')

    const fetched = await fetchMcpSkillDocument(mockMcp, 'skill://acme/sql-tuner')
    assert.equal(fetched.ok, true)
    assert.equal(fetched.name, 'sql-tuner')
    assert.equal(fetched.contentHash.length, 64)

    const materialized = await materializeMcpSkillToStore(mockMcp, 'skill://acme/sql-tuner', {
      storeRoot,
      lockfilePath,
    })
    assert.equal(materialized.ok, true)
    assert.equal(materialized.name, 'sql-tuner')

    // End-to-end through service + /graft mcp command
    const service = apply({}, { storeRoot, lockfilePath, mcpClient: mockMcp, autoHydrate: false })
    const cmdOut = await handleGraftCommand(service, 'mcp "skill://acme/sql-tuner"')
    assert.match(cmdOut, /Admitted MCP skill \(1\): sql-tuner/)
  })
})

test('Wave 1.4: droppedFields severity classification and PTC 120s / Windows POSIX preflight linter', () => {
  const parsed = parseSkillDocument(
    '---\nname: risky-skill\ndescription: Demo\nhooks: pre-tool\nallowedTools: Bash\nmodel: claude-opus\n---\nRun script.',
  )
  assert.deepEqual(parsed.droppedFields, ['hooks', 'allowedTools', 'model'])
  assert.equal(DROPPED_FIELD_SEVERITY.hooks, 'critical')
  assert.equal(DROPPED_FIELD_SEVERITY.allowedTools, 'warning')
  assert.equal(DROPPED_FIELD_SEVERITY.model, 'info')
  assert.equal(parsed.droppedFieldDetails.length, 3)
  assert.equal(parsed.droppedFieldDetails[0].severity, 'critical')
  assert.equal(parsed.droppedFieldDetails[1].severity, 'warning')
  assert.equal(parsed.droppedFieldDetails[2].severity, 'info')

  const posixAndTimeoutBody = [
    'Use `run_code` and call `ask_user_question` for approval.',
    '```bash',
    '#!/bin/bash',
    'export FOO=bar',
    'rm -rf /tmp/cache && sed -i "s/a/b/g" file.txt',
    '```',
  ].join('\n')

  const lint = lintSkillRuntimeCompatibility(posixAndTimeoutBody, { hasScripts: true, ptcMode: true })
  assert.equal(lint.hasPtcTimeoutRisk, true)
  assert.equal(lint.windowsPortability, 'posix-only')
  assert.ok(lint.findings.some((f) => f.code === 'PTC_INTERACTIVE_TIMEOUT_RISK'))
  assert.ok(lint.findings.some((f) => f.code === 'WINDOWS_POSIX_SHELL_IDIOM'))

  const adapted = adaptSkillBodyForDsh(posixAndTimeoutBody, {
    skillDir: 'C:\\skills\\demo',
    ptcMode: true,
    hasScripts: true,
    droppedFields: parsed.droppedFields,
  })
  assert.match(adapted.body, /\[PTC_INTERACTIVE_TIMEOUT_RISK\]/)
  assert.match(adapted.body, /\[WINDOWS_POSIX_SHELL_IDIOM\]/)
  assert.equal(adapted.runtimeLint.windowsPortability, 'posix-only')

  // Clean body stays untouched and clean
  const cleanLint = lintSkillRuntimeCompatibility('Use `rg` to inspect TypeScript files.')
  assert.equal(cleanLint.windowsPortability, 'clean')
  assert.equal(cleanLint.hasPtcTimeoutRisk, false)
  assert.equal(cleanLint.findings.length, 0)
})
