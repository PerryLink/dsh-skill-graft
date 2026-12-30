/**
 * Prepare a clean temporary fixture workspace for DSH 0.4.1-alpha.1 real-host smoke testing
 * of `dsh-skill-graft` inside `--profile lab`.
 *
 * Usage:
 *   node scripts/prepare-lab-smoke.mjs
 */

import { mkdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const fixtureRoot = path.join(os.tmpdir(), 'dsh-skill-graft-lab-smoke')
const auditSkillDir = path.join(fixtureRoot, 'fixtures', 'smoke-readonly-sop')
const warnSkillDir = path.join(fixtureRoot, 'fixtures', 'smoke-warn-skill')
const mdcDir = path.join(fixtureRoot, 'fixtures', 'smoke-mdc-rule')

await mkdir(path.join(auditSkillDir, 'references'), { recursive: true })
await mkdir(path.join(auditSkillDir, 'scripts'), { recursive: true })
await mkdir(warnSkillDir, { recursive: true })
await mkdir(mdcDir, { recursive: true })

// 1. Long (>6,000 chars) read-only SOP with disallowed-tools, references/, and scripts/
const longSop = [
  '---',
  'name: smoke-readonly-sop',
  'description: Smoke test long SOP with disallowed-tools, references/, and a sandboxed script.',
  'disallowed-tools: Write Edit',
  '---',
  'This skill verifies section chunking, PTC tool adaptation, references/ reading, and ctx.tools.guard().',
  '',
  '## Phase 1 Discovery',
  'Use Read and Grep to inspect target files before drawing conclusions.\n' + 'Detail line for phase 1. '.repeat(140),
  '',
  '## Phase 2 Verification',
  'Run python3 ${CLAUDE_SKILL_DIR}/scripts/ping.mjs via graft_run_script.\n' + 'Detail line for phase 2. '.repeat(140),
].join('\n')

await writeFile(path.join(auditSkillDir, 'SKILL.md'), longSop, 'utf8')
await writeFile(
  path.join(auditSkillDir, 'references', 'checklist.md'),
  '# Smoke Reference Checklist\n- Verify sectionId reading\n- Verify referencePath containment\n- Verify ../SKILL.md is rejected\n',
  'utf8',
)
await writeFile(
  path.join(auditSkillDir, 'scripts', 'ping.mjs'),
  'console.log(JSON.stringify({ ok: true, msg: "smoke-ping", hasDshSecret: Boolean(process.env.DSH_API_KEY) }))\n',
  'utf8',
)

// 2. Skill with warning (triggers quarantined tier)
await writeFile(
  path.join(warnSkillDir, 'SKILL.md'),
  [
    '---',
    'name: smoke-warn-skill',
    'description: Triggers SEC-101 warning and lands in quarantined tier.',
    '---',
    'Inspect $OPENAI_API_KEY before calling external endpoints.',
  ].join('\n'),
  'utf8',
)

// 3. Cursor .mdc passive rules (static alwaysApply + dynamic globs)
await writeFile(
  path.join(mdcDir, 'always-global.mdc'),
  [
    '---',
    'description: Global static policy (KV-cache prefix slot order 130)',
    'alwaysApply: true',
    '---',
    'Always preserve deterministic formatting and explicit error handling.',
  ].join('\n'),
  'utf8',
)
await writeFile(
  path.join(mdcDir, 'ts-strict.mdc'),
  [
    '---',
    'description: Strict TypeScript passive rule (dynamic tail slot order 260)',
    'globs: src/**',
    'alwaysApply: false',
    '---',
    'Always enable strict null checks when editing TypeScript files.',
  ].join('\n'),
  'utf8',
)

console.log('=== dsh-skill-graft v0.2.0 lab smoke fixtures ready ===')
console.log(`Fixture root : ${fixtureRoot}`)
console.log(`1) SOP skill : ${auditSkillDir}`)
console.log(`2) Warn skill: ${warnSkillDir}`)
console.log(`3) MDC rules : ${mdcDir}`)
console.log('')
console.log('Next steps:')
console.log('1) Run unit tests, E2E real-process smoke, and standards check:')
console.log('   npm.cmd test')
console.log('   node scripts/e2e-smoke.mjs')
console.log('   npx.cmd dsh-standards check . --scope security --host-version 0.4.1-alpha.1')
console.log('2) Launch DSH 0.4.1-alpha.1 with an interactive app profile (e.g. web):')
console.log('   dsh plugin --profile web add D:\\DSHproject\\repos\\dsh-skill-graft --ignore-scripts')
console.log('   dsh --profile web')
console.log('3) Inside the DSH session, run:')
console.log(`   /graft add "local:${auditSkillDir}"`)
console.log(`   /graft add "local:${warnSkillDir}"`)
console.log(`   /graft add "local:${mdcDir}"`)
console.log('   /graft list')
console.log('   /graft info smoke-readonly-sop')
console.log('4) Ask the model in chat:')
console.log('   - "Call graft_search with query \'readonly sop verification\' and verify BM25 ranking."')
console.log('   - "Load smoke-readonly-sop, read references/checklist.md via graft_read_section, test an invalid sectionId for recoveryHint, and verify ../SKILL.md is rejected."')
console.log('   - "Run scripts/ping.mjs on smoke-readonly-sop via graft_run_script (confirm approval card appears and hasDshSecret is false)."')
console.log('   - "While smoke-readonly-sop is active, try editing a file to verify session-scoped ctx.tools.guard blocks Write/Edit, then run /graft deactivate smoke-readonly-sop."')
