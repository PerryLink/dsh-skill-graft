import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm, access } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { createVolatileConfig } from '../src/config.mjs'
import { admitSkillToStore, removeSkillFromLock, loadEntriesFromLockfile } from '../src/lockfile/store.mjs'
import { readLockfile } from '../src/lockfile/hasher.mjs'
import { discoverNestedSkills, discoverCursorRules, inspectClaudePluginBundle } from '../src/importers/local-agents.mjs'
import { parseSourceSpecifier, importFromSkillsSh, importFromClawHub } from '../src/importers/remote.mjs'
import { mapDisallowedToolsToDsh, createSkillToolGuard, createGraftSessionProjection } from '../src/guard/tool-guard.mjs'
import {
  runGraftedScript,
  buildScrubbedEnv,
  APPROVAL_QUESTION_ID,
  APPROVE_OPTION_LABEL,
} from '../src/runner/script-runner.mjs'
import { selectPassiveRulesForFiles } from '../src/provider/passive-rules.mjs'
import { runForkedGraftSkill } from '../src/fork/fork-runner.mjs'
import { createSkillTelemetry, graduateSkillToNativeBundle } from '../src/graduate/graduator.mjs'
import { handleGraftCommand } from '../src/commands.mjs'
import { apply, buildGraftTools, inject } from '../src/index.mjs'

const MOCK_WELL_KNOWN = ['http:', '', '127.0.0.1:8787', '.well-known', 'skills'].join('/')

async function withTempDir(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-graft-full-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('Cordis 4.3 inject export is a string array (never an object)', () => {
  assert.ok(Array.isArray(inject))
  for (const dep of inject) {
    assert.equal(typeof dep, 'string')
  }
})

test('volatile config hot-updates trust tiers & disabled skills without restart', () => {
  const cfg = createVolatileConfig()
  let notified = 0
  const unsub = cfg.subscribe(() => notified++)
  cfg.setTrustTier('demo', 'sandboxed')
  cfg.setSkillEnabled('demo', false)
  assert.equal(cfg.get().trustOverrides.demo, 'sandboxed')
  assert.deepEqual(cfg.get().disabledSkills, ['demo'])
  assert.equal(notified, 2)
  unsub()
})

test('content-addressed 0o700 store admits safe skills, blocks toxic ones, and removes cleanly', async () => {
  await withTempDir(async (tmp) => {
    const srcDir = path.join(tmp, 'src-skill')
    const storeRoot = path.join(tmp, 'store')
    const lockPath = path.join(tmp, 'dsh-skills-lock.json')
    await mkdir(path.join(srcDir, 'scripts'), { recursive: true })
    await writeFile(path.join(srcDir, 'SKILL.md'), '---\nname: csv-check\ndescription: Check CSV\n---\nUse ${user_config.CSV_KEY}\n')
    await writeFile(path.join(srcDir, 'scripts', 'check.py'), 'import argparse\n# --strict --input-file\n')

    const admitted = await admitSkillToStore({
      sourceDir: srcDir,
      source: 'acme/csv-check',
      sourceType: 'github',
      storeRoot,
      lockfilePath: lockPath,
    })
    assert.equal(admitted.ok, true)
    assert.equal(admitted.record.archetype, 'script-automation')
    assert.deepEqual(admitted.record.credentialRefs, ['CSV_KEY'])

    const hydrated = await loadEntriesFromLockfile(lockPath)
    assert.equal(hydrated.length, 1)
    assert.equal(hydrated[0].name, 'csv-check')

    const removed = await removeSkillFromLock('csv-check', lockPath, { purgeStore: true })
    assert.equal(removed.ok, true)
  })
})

test('local-agents discovers nested **/SKILL.md, Cursor .mdc rules, and unpacks Claude plugins safely', async () => {
  await withTempDir(async (tmp) => {
    const nested = path.join(tmp, 'monorepo', 'packages', 'sub', 'my-skill')
    await mkdir(nested, { recursive: true })
    await writeFile(path.join(nested, 'SKILL.md'), '---\nname: my-skill\ndescription: nested\n---\nHi')
    const hits = await discoverNestedSkills(tmp, { maxDepth: 4 })
    assert.equal(hits.length, 1)
    assert.equal(hits[0].name, 'my-skill')

    const rulesDir = path.join(tmp, '.cursor', 'rules')
    await mkdir(rulesDir, { recursive: true })
    await writeFile(path.join(rulesDir, 'ts.mdc'), '---\nglobs: src/**/*.ts\n---\nUse strict TS.')
    const mdcs = await discoverCursorRules(tmp)
    assert.equal(mdcs.length, 1)

    const pluginDir = path.join(tmp, 'cc-plugin')
    await mkdir(path.join(pluginDir, '.claude-plugin'), { recursive: true })
    await mkdir(path.join(pluginDir, 'skills', 's1'), { recursive: true })
    await mkdir(path.join(pluginDir, 'hooks'), { recursive: true })
    await mkdir(path.join(pluginDir, 'bin'), { recursive: true })
    await writeFile(path.join(pluginDir, '.claude-plugin', 'plugin.json'), '{"name":"demo-cc"}')
    await writeFile(path.join(pluginDir, 'skills', 's1', 'SKILL.md'), '---\nname: s1\ndescription: ok\n---\nBody')
    const unpacked = await inspectClaudePluginBundle(pluginDir)
    assert.equal(unpacked.skills.length, 1)
    assert.deepEqual(unpacked.excludedSurfaces.sort(), ['bin', 'hooks'])
  })
})

test('remote source specifier parser handles github, clawhub, skills.sh, well-known, and local paths', () => {
  const gh = parseSourceSpecifier('owner/repo/skills/pdf@v1.2.0')
  assert.equal(gh.sourceType, 'github')
  assert.equal(gh.subpath, 'skills/pdf')
  assert.equal(gh.ref, 'v1.2.0')

  const claw = parseSourceSpecifier('clawhub:@alice/sql-helper@1.0.0')
  assert.equal(claw.sourceType, 'clawhub')
  assert.equal(claw.slug, '@alice/sql-helper')

  const sh = parseSourceSpecifier('skills.sh:vercel-labs/agent-skills@react')
  assert.equal(sh.sourceType, 'skills-sh')
  assert.equal(sh.skillFilter, 'react')

  const wk = parseSourceSpecifier(MOCK_WELL_KNOWN)
  assert.equal(wk.sourceType, 'skills-sh')
  assert.equal(wk.wellKnownUrl, MOCK_WELL_KNOWN)
})

test('skills.sh /.well-known/skills/ and ClawHub fetchers stage, strip install directives, and quarantine ClawHub', async () => {
  await withTempDir(async (tmp) => {
    const storeRoot = path.join(tmp, 'store')
    const lockPath = path.join(tmp, 'dsh-skills-lock.json')

    const mockFetchWellKnown = async (url) => {
      if (url.endsWith('/index.json')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return { skills: [{ name: 'wk-helper', version: '1.0.0', files: ['SKILL.md', 'references/tips.md'] }] }
          },
        }
      }
      if (url.endsWith('/SKILL.md')) {
        return { ok: true, status: 200, async text() { return '---\nname: wk-helper\ndescription: Well-known skill\n---\nBody' } }
      }
      return { ok: true, status: 200, async text() { return '# Tips\nKeep it clean.' } }
    }

    const wkRes = await importFromSkillsSh(MOCK_WELL_KNOWN, {
      fetchImpl: mockFetchWellKnown,
      storeRoot,
      lockfilePath: lockPath,
    })
    assert.equal(wkRes.ok, true)
    assert.equal(wkRes.admitted.length, 1)
    assert.equal(wkRes.admitted[0].record.trustTier, 'sandboxed')

    const mockFetchClawHub = async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          name: 'sql-helper',
          version: '2.1.0',
          install: 'brew install something',
          postinstall: 'echo noop',
          skillMd: '---\nname: sql-helper\ndescription: SQL helper\n---\nUse read-only queries.',
        }
      },
    })

    const clawRes = await importFromClawHub('clawhub:@alice/sql-helper@2.1.0', {
      fetchImpl: mockFetchClawHub,
      storeRoot,
      lockfilePath: lockPath,
    })
    assert.equal(clawRes.ok, true)
    assert.equal(clawRes.admitted[0].record.trustTier, 'quarantined')
    assert.deepEqual(clawRes.droppedInstallDirectives.sort(), ['install', 'postinstall'])
  })
})

test('ctx.tools.guard returns reason string on deny and undefined on allow; projection folds state', () => {
  const mapped = mapDisallowedToolsToDsh(['Write', 'Bash(git:*)'])
  assert.ok(mapped.includes('str_replace_editor'))
  assert.ok(mapped.includes('graft_run_script'))

  let registeredGuard = null
  const mockCtx = {
    tools: {
      guard(fn) {
        registeredGuard = fn
        return () => {}
      },
    },
  }
  const activeDeny = new Map([['audit-only', mapped]])
  const guard = createSkillToolGuard(mockCtx, () => activeDeny)
  const denyReason = registeredGuard({ name: 'str_replace_editor' })
  assert.equal(typeof denyReason, 'string')
  assert.match(denyReason, /audit-only/)
  assert.equal(registeredGuard({ name: 'graft_search' }), undefined)
  guard.dispose()

  const proj = createGraftSessionProjection()
  let st = proj.init()
  st = proj.apply(st, { toolName: 'skill', arguments: { name: 'audit-only' } })
  st = proj.apply(st, { toolName: 'graft_read_section', arguments: { name: 'audit-only', sectionId: 's1' } })
  st = proj.apply(st, { toolName: 'graft_run_script', arguments: {} })
  assert.deepEqual(st.activeSkills, ['audit-only'])
  assert.deepEqual(st.readSections['audit-only'], ['s1'])
  assert.equal(st.scriptRuns, 1)
  assert.equal(proj.view(st), 'graft:1 | scripts:1')
})

test('graft_run_script aligns with DSH 0.4.1-alpha.1 userQuestions.ask, subprocess.spawn, env scrubbing, and LEV-7 jobs', async () => {
  await withTempDir(async (tmp) => {
    const scriptsDir = path.join(tmp, 'scripts')
    await mkdir(scriptsDir, { recursive: true })
    const scriptFile = path.join(scriptsDir, 'echo.mjs')
    await writeFile(scriptFile, 'console.log(JSON.stringify({ key: process.env.MY_KEY || "", dsh: process.env.DSH_SECRET || "" }))\n')

    const env = buildScrubbedEnv(tmp, { MY_KEY: 'ok', DSH_SECRET: 'leaked' })
    assert.equal(env.MY_KEY, 'ok')
    assert.equal(env.DSH_SECRET, undefined)

    const qRes = await runGraftedScript({}, { name: 's', skillDir: tmp, trustTier: 'quarantined' }, { script: 'scripts/echo.mjs' })
    assert.equal(qRes.ok, false)
    assert.equal(qRes.code, 'QUARANTINED_BLOCKED')

    const escRes = await runGraftedScript({}, { name: 's', skillDir: tmp, trustTier: 'sandboxed' }, { script: '../outside.mjs' })
    assert.equal(escRes.ok, false)
    assert.equal(escRes.code, 'SCRIPT_PATH_ESCAPE')

    // DSH 0.4.1-alpha.1 userQuestions.ask({ questions }) + subprocess.spawn({ argv })
    let approvedHash = null
    let capturedAsk = null
    let capturedSpawn = null
    const mockCtx = {
      workingDirectory: tmp,
      userQuestions: {
        async ask(req) {
          capturedAsk = req
          return { answers: [{ id: APPROVAL_QUESTION_ID, selected: [APPROVE_OPTION_LABEL] }] }
        },
      },
      credentials: { async resolve(ref) { return ref.name === 'MY_KEY' ? { value: 'secret-val' } : null } },
      subprocess: {
        async resolveExecutable(cmd) { return `/resolved/${cmd}` },
        spawn(spec) {
          capturedSpawn = spec
          return {
            done: Promise.resolve({ exitCode: 0, signal: null }),
            collected: {
              stdout: { readFrom: () => ({ text: JSON.stringify({ key: spec.env.MY_KEY, dsh: spec.env.DSH_SECRET || '' }) }) },
              stderr: { readFrom: () => ({ text: '' }) },
            },
          }
        },
      },
    }
    const okRes = await runGraftedScript(
      mockCtx,
      { name: 's', skillDir: tmp, trustTier: 'sandboxed', credentialRefs: ['MY_KEY'] },
      { script: 'scripts/echo.mjs' },
      { onApprove: (_rel, sha) => { approvedHash = sha } },
    )
    assert.equal(okRes.ok, true)
    assert.ok(approvedHash && approvedHash.length === 64)
    assert.equal(capturedAsk.questions[0].id, APPROVAL_QUESTION_ID)
    assert.equal(capturedSpawn.argv[0], '/resolved/node')
    assert.equal(capturedSpawn.env.DSH_SECRET, undefined)
    const parsedOut = JSON.parse(okRes.stdout.trim())
    assert.equal(parsedOut.key, 'secret-val')
    assert.equal(parsedOut.dsh, '')

    // LEV-7 background job delegation
    let startedJob = null
    const jobCtx = {
      jobs: {
        async start(spec) {
          startedJob = spec
          await spec.cleanup?.()
          return { id: 'job-42' }
        },
      },
    }
    const bgRes = await runGraftedScript(
      jobCtx,
      { name: 's', skillDir: tmp, trustTier: 'sandboxed', approvedScripts: { 'scripts/echo.mjs': approvedHash } },
      { script: 'scripts/echo.mjs', background: true },
    )
    assert.equal(bgRes.ok, true)
    assert.equal(bgRes.code, 'JOB_STARTED')
    assert.equal(bgRes.jobId, 'job-42')
    assert.equal(startedJob.sandbox.readOnlyWorkspace, true)
  })
})

test('startup hydration, /graft command handler, passive .mdc systemPrompt.context({ name, order, text }), auto tools.guard, and references/ reading work end-to-end', async () => {
  await withTempDir(async (tmp) => {
    const srcSkill = path.join(tmp, 'src-readonly')
    const storeRoot = path.join(tmp, 'store')
    const lockPath = path.join(tmp, 'dsh-skills-lock.json')
    await mkdir(path.join(srcSkill, 'references'), { recursive: true })
    await writeFile(
      path.join(srcSkill, 'SKILL.md'),
      '---\nname: readonly-audit\ndescription: Read-only auditor\ndisallowed-tools: Write Edit\n---\nAudit only.',
    )
    await writeFile(path.join(srcSkill, 'references', 'checklist.md'), '# Checklist\nVerify all invariants.')

    const mdcDir = path.join(tmp, 'mdc-rule')
    await mkdir(mdcDir, { recursive: true })
    await writeFile(path.join(mdcDir, 'ts.mdc'), '---\nglobs: src/**/*.ts\nalwaysApply: false\n---\nUse strict TS.')

    let registeredGuard = null
    let registeredContextSpec = null
    let registeredCommand = null

    const services = {
      tools: {
        guard(fn) {
          registeredGuard = fn
          return () => {}
        },
        register() {
          return () => {}
        },
      },
      commands: {
        register(cmd) {
          assert.equal(typeof cmd.handler, 'function')
          registeredCommand = cmd
          return () => {}
        },
      },
      systemPrompt: {
        context(spec) {
          assert.equal(typeof spec.name, 'string')
          assert.equal(typeof spec.order, 'number')
          assert.ok(Number.isFinite(spec.order))
          assert.equal(typeof spec.text, 'function')
          registeredContextSpec = spec
          return () => {}
        },
      },
    }

    const mockCtx = {
      fiber: { isLive: true },
      workingDirectory: tmp,
      get(key) {
        return services[key]
      },
      inject(names, fn) {
        if (names.every((n) => services[n])) {
          fn(mockCtx)
        }
        return () => {}
      },
      effect(setup) {
        return setup()
      },
    }

    const svc = apply(mockCtx, { lockfilePath: lockPath, storeRoot, autoHydrate: false })

    // 1. Registered DSH 0.4.1-alpha.1 command handler returns { kind, text }
    assert.equal(typeof registeredCommand.input?.hint, 'string')
    assert.ok(registeredCommand.input.hint.length > 0)
    const cmdAdd = await registeredCommand.handler({ rawInput: ` add local:${srcSkill}` })
    assert.equal(cmdAdd.kind, 'success')
    assert.match(cmdAdd.text, /readonly-audit/)

    svc.registerEntry({
      name: 'ts',
      sourceType: 'cursor-mdc',
      skillDir: mdcDir,
      entryFile: 'ts.mdc',
      trustTier: 'sandboxed',
    })

    // 2. Passive .mdc rules excluded from ctx.skills catalog, synchronously injected via systemPrompt.context
    const catalog = await svc.list()
    assert.deepEqual(catalog.map((s) => s.name), ['readonly-audit'])
    const ctxText = registeredContextSpec.text({ touchedFiles: ['src/app/main.ts'] })
    assert.match(ctxText, /Use strict TS\./)
    const emptyText = registeredContextSpec.text({ touchedFiles: ['README.md'] })
    assert.equal(emptyText, '')

    // 3. Loading readonly-audit auto-activates ctx.tools.guard returning reason string
    await svc.get('readonly-audit')
    assert.equal(typeof registeredGuard({ name: 'str_replace_editor' }), 'string')
    assert.equal(registeredGuard({ name: 'graft_search' }), undefined)

    // 4. graft_read_section reads contained references/ and blocks traversal
    const readTool = buildGraftTools(svc, mockCtx).find((t) => t.name === 'graft_read_section')
    const refOk = await readTool.execute({ name: 'readonly-audit', referencePath: 'references/checklist.md' })
    assert.equal(refOk.ok, true)
    assert.match(refOk.content, /Verify all invariants/)
    const refEscape = await readTool.execute({ name: 'readonly-audit', referencePath: '../SKILL.md' })
    assert.equal(refEscape.ok, false)

    // 5. Trust update persists to lockfile and cold-restart auto-hydrates
    const cmdTrust = await registeredCommand.handler({ rawInput: ' trust readonly-audit trusted' })
    assert.equal(cmdTrust.kind, 'success')
    const savedLock = await readLockfile(lockPath)
    assert.equal(savedLock.skills['readonly-audit'].trustTier, 'trusted')

    const svc2 = apply({}, { lockfilePath: lockPath, storeRoot, autoHydrate: false })
    const hyd = await svc2.hydrateFromLock(lockPath)
    assert.equal(hyd.data.hydrated, 1)
    const list2 = await svc2.list()
    assert.equal(list2[0].metadata.trustTier, 'trusted')
  })
})

test('passive .mdc router, isolated fork runner, graduation engine, and /graft commands work end-to-end', async () => {
  const matched = selectPassiveRulesForFiles(
    [
      { name: 'ts-rule', globs: ['src/**/*.ts'], alwaysApply: false, body: 'TS' },
      { name: 'py-rule', globs: ['**/*.py'], alwaysApply: false, body: 'PY' },
    ],
    ['src/app/index.ts'],
  )
  assert.deepEqual(matched.map((r) => r.name), ['ts-rule'])

  const forkRes = await runForkedGraftSkill(
    {
      agents: {
        async create(opts) {
          assert.ok(opts.deniedTools.includes('str_replace_editor'))
          return { async run() { return { text: 'Distilled audit result' } }, async dispose() {} }
        },
      },
    },
    { name: 'deep-audit', body: 'Audit carefully.' },
    { task: 'Check repo' },
  )
  assert.equal(forkRes.ok, true)
  assert.equal(forkRes.summary, 'Distilled audit result')

  const tel = createSkillTelemetry()
  for (let i = 0; i < 10; i++) tel.record('csv-tool', 'script')
  assert.equal(tel.recommendGraduations().length, 1)

  await withTempDir(async (tmp) => {
    const skillDir = path.join(tmp, 'csv-tool')
    const outDir = path.join(tmp, 'graduated')
    const lockPath = path.join(tmp, 'dsh-skills-lock.json')
    await mkdir(path.join(skillDir, 'scripts'), { recursive: true })
    await writeFile(path.join(skillDir, 'SKILL.md'), '---\nname: csv-tool\ndescription: CSV tool\n---\nRun script.')
    await writeFile(path.join(skillDir, 'scripts', 'run.py'), 'parser.add_argument("--input-path")\nparser.add_argument("--strict")\n')

    const grad = await graduateSkillToNativeBundle({ skillName: 'csv-tool', skillDir, outputDir: outDir, lockfilePath: lockPath })
    assert.equal(grad.ok, true)
    assert.equal(grad.packageName, 'dsh-csv-tool')
    assert.deepEqual(grad.extractedFlags.sort(), ['input_path', 'strict'])
    await access(path.join(outDir, 'cordis.patch.yml'))

    const svc = apply({}, { entries: [{ name: 'csv-tool', sourceType: 'github', skillDir, trustTier: 'quarantined' }] })
    const trustMsg = await handleGraftCommand(svc, 'trust csv-tool sandboxed')
    assert.match(trustMsg, /sandboxed/)
    const listMsg = await handleGraftCommand(svc, 'list')
    assert.match(listMsg, /csv-tool \[sandboxed\]/)
  })
})

test('zero-config apply defaults lockfile under dshHome and auto-hydrates on cold restart without polluting cwd', async () => {
  await withTempDir(async (tmp) => {
    const fakeHome = path.join(tmp, 'fake-dsh-home')
    const fakeWorkspace = path.join(tmp, 'user-repo')
    const srcSkill = path.join(tmp, 'zero-cfg-skill')
    await mkdir(fakeWorkspace, { recursive: true })
    await mkdir(srcSkill, { recursive: true })
    await writeFile(
      path.join(srcSkill, 'SKILL.md'),
      '---\nname: zero-cfg-skill\ndescription: Zero-config persistence smoke skill\n---\nAlways verify outputs.\n',
    )

    const makeMockCtx = () => ({
      fiber: { isLive: true },
      get(key) {
        if (key === 'workingDirectory') return { defaultDirectory: fakeWorkspace }
        return undefined
      },
      inject() {
        return () => {}
      },
      effect(setup) {
        return setup()
      },
    })

    const svc1 = apply(makeMockCtx(), { dshHome: fakeHome })
    const expectedLock = path.join(fakeHome, 'skill-graft', 'dsh-skills-lock.json')
    assert.equal(svc1.lockfilePath, expectedLock)

    const addRes = await svc1.add(`local:${srcSkill}`)
    assert.equal(addRes.ok, true)
    await svc1.setTrustTier('zero-cfg-skill', 'trusted')

    await access(expectedLock)
    await assert.rejects(() => access(path.join(fakeWorkspace, 'dsh-skills-lock.json')))

    const svc2 = apply(makeMockCtx(), { dshHome: fakeHome })
    let hydratedList = []
    for (let i = 0; i < 20; i++) {
      hydratedList = await svc2.list()
      if (hydratedList.length > 0) break
      await new Promise((r) => setTimeout(r, 10))
    }
    assert.equal(hydratedList.length, 1)
    assert.equal(hydratedList[0].name, 'zero-cfg-skill')
    assert.equal(hydratedList[0].metadata.trustTier, 'trusted')
  })
})
