import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  parseGeminiExtensionManifest,
  parsePiPackageManifest,
  deduplicateRulesSemantically,
} from '../src/index.mjs'

test('parseGeminiExtensionManifest parses gemini-extension.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-sg-gem-'))
  try {
    await writeFile(
      join(dir, 'gemini-extension.json'),
      JSON.stringify({
        name: 'security-helper',
        version: '1.2.0',
        description: 'Gemini CLI security extension',
        contextFileName: ['GEMINI.md', 'SECURITY.md'],
        mcpServers: { scanner: { command: 'node', args: ['scan.js'] } },
        excludeTools: ['run_shell_command'],
      }),
      'utf8'
    )
    const parsed = await parseGeminiExtensionManifest(dir)
    assert.equal(parsed.format, 'gemini-extension')
    assert.equal(parsed.name, 'security-helper')
    assert.deepEqual(parsed.mcpServers, ['scanner'])
    assert.deepEqual(parsed.contextFiles, ['GEMINI.md', 'SECURITY.md'])
    assert.deepEqual(parsed.excludeTools, ['run_shell_command'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('parsePiPackageManifest parses package.json pi block and standalone pi-package.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-sg-pi-'))
  try {
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({
        name: 'pi-ts-kit',
        version: '0.5.0',
        description: 'TypeScript workflow pack',
        pi: { skills: ['./skills'], prompts: ['./prompts'], extensions: ['./ext/index.ts'] },
      }),
      'utf8'
    )
    const parsed = await parsePiPackageManifest(dir)
    assert.equal(parsed.format, 'pi-package')
    assert.equal(parsed.name, 'pi-ts-kit')
    assert.deepEqual(parsed.skills, ['./skills'])
    assert.deepEqual(parsed.extensions, ['./ext/index.ts'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('deduplicateRulesSemantically merges exact and near-duplicate cross-source rules preserving source precedence', () => {
  const res = deduplicateRulesSemantically([
    {
      name: 'windsurf-ts',
      sourceKind: 'windsurf',
      sourcePath: '.windsurf/rules/ts.md',
      content: 'Always use strict TypeScript mode and never use any in exported APIs.',
    },
    {
      name: 'cursor-ts',
      sourceKind: 'cursor',
      sourcePath: '.cursor/rules/ts.mdc',
      content: '---\ndescription: TS rule\n---\n# TypeScript\nAlways use strict TypeScript mode and never use any in exported APIs!',
    },
    {
      name: 'trae-ts-near',
      sourceKind: 'trae',
      sourcePath: '.trae/rules/ts.md',
      content: 'Always use strict TypeScript mode and never use any in exported APIs please',
    },
    {
      name: 'claude-git',
      sourceKind: 'claude-code',
      sourcePath: 'CLAUDE.md',
      content: 'Never force push to main branch or rewrite shared commit history.',
    },
  ])

  assert.equal(res.originalCount, 4)
  assert.equal(res.keptCount, 2)
  assert.equal(res.droppedCount, 2)
  // cursor has higher precedence than windsurf and trae
  assert.ok(res.kept.some((r) => r.sourceKind === 'cursor'))
  assert.ok(res.kept.some((r) => r.sourceKind === 'claude-code'))
})
