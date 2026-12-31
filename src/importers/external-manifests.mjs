/**
 * @module dsh-skill-graft/importers/external-manifests
 * Wave 5B importers for:
 * 1. Gemini CLI extension manifests (`gemini-extension.json`)
 * 2. Pi Package manifests (`pi-package.json` or `package.json` with `"pi"` field)
 * 3. Cross-source semantic rule deduplication across `.cursor/rules`, `.trae/rules`,
 *    `.windsurf/rules`, `CLAUDE.md`, and `AGENTS.md`.
 */

import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Canonical cross-source rule priority (lower wins).
 * Discovery/importers emit more specific sourceTypes (e.g. `cursor-mdc`); those are mapped
 * through SOURCE_PRIORITY_ALIASES so passing a discovered sourceType directly as `sourceKind`
 * still honours source precedence instead of falling into the unknown 99 bucket.
 */
export const SOURCE_PRIORITY = Object.freeze({
  project: 0,
  dsh: 1,
  'claude-code': 2,
  cursor: 3,
  codex: 4,
  trae: 5,
  windsurf: 6,
  opencode: 7,
  gemini: 8,
  pi: 9,
  home: 10,
})

/** Discovery/import sourceType aliases mapped onto canonical SOURCE_PRIORITY keys. */
export const SOURCE_PRIORITY_ALIASES = Object.freeze({
  'claude-project': 'claude-code',
  'claude-local': 'claude-code',
  'cursor-mdc': 'cursor',
  'trae-rule': 'trae',
  'trae-local': 'trae',
  'trae-project': 'trae',
  'windsurf-rule': 'windsurf',
  'agents-local': 'codex',
  'codex-local': 'codex',
  'opencode-local': 'opencode',
  'opencode-project': 'opencode',
  'gemini-extension': 'gemini',
  'gemini-local': 'gemini',
  'gemini-project': 'gemini',
  'pi-package': 'pi',
  'pi-local': 'pi',
  'pi-project': 'pi',
})

/**
 * Resolve a sourceKind/sourceType (canonical or discovery alias) to its numeric priority.
 * @param {string | undefined} sourceKind
 * @returns {number}
 */
export function sourcePriorityFor(sourceKind) {
  const key = String(sourceKind ?? '').trim().toLowerCase()
  if (Object.prototype.hasOwnProperty.call(SOURCE_PRIORITY, key)) return SOURCE_PRIORITY[key]
  const canonical = SOURCE_PRIORITY_ALIASES[key]
  if (canonical && Object.prototype.hasOwnProperty.call(SOURCE_PRIORITY, canonical)) return SOURCE_PRIORITY[canonical]
  return 99
}

async function readJsonIfExists(filePath) {
  try {
    const raw = await readFile(filePath, 'utf8')
    return JSON.parse(raw)
  } catch (err) {
    if (err?.code === 'ENOENT') return null
    throw err
  }
}

/**
 * Parses a Gemini CLI `gemini-extension.json` manifest into a normalized DSH bundle descriptor.
 * @param {string} dirPath
 */
export async function parseGeminiExtensionManifest(dirPath) {
  const manifestPath = join(dirPath, 'gemini-extension.json')
  const raw = await readJsonIfExists(manifestPath)
  if (!raw || typeof raw !== 'object') return null

  const mcpServers = raw.mcpServers && typeof raw.mcpServers === 'object'
    ? Object.keys(raw.mcpServers)
    : []
  const contextFiles = Array.isArray(raw.contextFileName)
    ? raw.contextFileName.map(String)
    : typeof raw.contextFileName === 'string'
      ? [raw.contextFileName]
      : ['GEMINI.md']

  return {
    format: 'gemini-extension',
    manifestPath,
    name: String(raw.name || 'unnamed-gemini-extension'),
    version: String(raw.version || '0.0.0'),
    description: String(raw.description || ''),
    contextFiles,
    mcpServers,
    skillsDir: typeof raw.skills === 'string' ? raw.skills : 'skills',
    commandsDir: typeof raw.commands === 'string' ? raw.commands : 'commands',
    excludeTools: Array.isArray(raw.excludeTools) ? raw.excludeTools.map(String) : [],
  }
}

/**
 * Parses a Pi Package manifest (`pi-package.json` or `package.json` with a `"pi"` block).
 * @param {string} dirPath
 */
export async function parsePiPackageManifest(dirPath) {
  const piFile = join(dirPath, 'pi-package.json')
  const standalone = await readJsonIfExists(piFile)
  if (standalone && typeof standalone === 'object') {
    return {
      format: 'pi-package',
      manifestPath: piFile,
      name: String(standalone.name || 'unnamed-pi-package'),
      version: String(standalone.version || '0.0.0'),
      description: String(standalone.description || ''),
      skills: Array.isArray(standalone.skills) ? standalone.skills.map(String) : [],
      prompts: Array.isArray(standalone.prompts) ? standalone.prompts.map(String) : [],
      extensions: Array.isArray(standalone.extensions) ? standalone.extensions.map(String) : [],
      themes: Array.isArray(standalone.themes) ? standalone.themes.map(String) : [],
    }
  }

  const pkgFile = join(dirPath, 'package.json')
  const pkg = await readJsonIfExists(pkgFile)
  if (pkg && typeof pkg === 'object' && pkg.pi && typeof pkg.pi === 'object') {
    const pi = pkg.pi
    return {
      format: 'pi-package',
      manifestPath: pkgFile,
      name: String(pkg.name || 'unnamed-pi-package'),
      version: String(pkg.version || '0.0.0'),
      description: String(pkg.description || ''),
      skills: Array.isArray(pi.skills) ? pi.skills.map(String) : [],
      prompts: Array.isArray(pi.prompts) ? pi.prompts.map(String) : [],
      extensions: Array.isArray(pi.extensions) ? pi.extensions.map(String) : [],
      themes: Array.isArray(pi.themes) ? pi.themes.map(String) : [],
    }
  }

  return null
}

function normalizeRuleText(text) {
  return String(text || '')
    // Fold full-width/half-width characters & punctuation (ＡＢＣ -> ABC, ， -> ,) before tokenizing.
    .normalize('NFKC')
    .toLowerCase()
    .replace(/^---[\s\S]*?---\s*/m, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// CJK runs are tokenized per-character and by overlapping bigram so continuous Chinese text
// does not collapse into a single whitespace token.
const CJK_RUN_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu
const CJK_START_RE = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

function tokenizeRule(normalized) {
  const tokens = new Set()
  let hasCjk = false
  if (!normalized) return { tokens, hasCjk }
  for (const run of normalized.match(CJK_RUN_RE) || []) {
    if (CJK_START_RE.test(run)) {
      hasCjk = true
      const chars = [...run]
      for (let i = 0; i < chars.length; i += 1) {
        tokens.add(`c:${chars[i]}`)
        if (i + 1 < chars.length) tokens.add(`b:${chars[i]}${chars[i + 1]}`)
      }
    } else if (run.length >= 2) {
      tokens.add(run)
    }
  }
  return { tokens, hasCjk }
}

function jaccardSimilarity(setA, setB) {
  if (setA.size === 0 && setB.size === 0) return 1
  if (setA.size === 0 || setB.size === 0) return 0
  let intersection = 0
  for (const token of setA) {
    if (setB.has(token)) intersection += 1
  }
  const union = setA.size + setB.size - intersection
  return union === 0 ? 0 : intersection / union
}

/**
 * Deduplicates imported rules across heterogeneous sources (Cursor/Trae/Windsurf/Claude/Codex)
 * using exact normalized fingerprints + Jaccard semantic token similarity.
 * Keeps the highest-priority source and records dropped duplicates for auditability.
 *
 * @param {Array<{ id?: string, name?: string, sourceKind?: string, sourcePath?: string, content: string }>} rules
 * @param {{ similarityThreshold?: number }} [options]
 */
export function deduplicateRulesSemantically(rules, options = {}) {
  const explicitThreshold = Number.isFinite(options.similarityThreshold) ? options.similarityThreshold : null
  const threshold = explicitThreshold ?? 0.85
  // Character/bigram tokenization creates more tokens for CJK text, so a one-word edit lowers
  // raw Jaccard more than in whitespace-tokenized English. Calibrate the CJK-pair threshold
  // (default 0.80) so one-word Chinese near-duplicates merge while unrelated rules stay apart.
  const cjkThreshold =
    explicitThreshold !== null
      ? explicitThreshold
      : Number.isFinite(options.cjkSimilarityThreshold)
        ? options.cjkSimilarityThreshold
        : 0.8
  const ranked = [...(rules || [])].sort((a, b) => {
    const pa = sourcePriorityFor(a?.sourceKind)
    const pb = sourcePriorityFor(b?.sourceKind)
    if (pa !== pb) return pa - pb
    return String(a?.name || a?.sourcePath || '').localeCompare(String(b?.name || b?.sourcePath || ''))
  })

  const kept = []
  const keptMeta = []
  const duplicates = []

  for (const rule of ranked) {
    const normalized = normalizeRuleText(rule.content)
    const fp = createHash('sha256').update(normalized, 'utf8').digest('hex').slice(0, 16)
    const { tokens, hasCjk } = tokenizeRule(normalized)

    let matched = null
    let matchReason = null
    let score = 0

    for (const existing of keptMeta) {
      if (existing.fp === fp) {
        matched = existing.rule
        matchReason = 'exact-normalized'
        score = 1
        break
      }
      const sim = jaccardSimilarity(tokens, existing.tokens)
      const pairThreshold = hasCjk || existing.hasCjk ? cjkThreshold : threshold
      if (sim >= pairThreshold) {
        matched = existing.rule
        matchReason = 'semantic-jaccard'
        score = Number(sim.toFixed(3))
        break
      }
    }

    if (matched) {
      duplicates.push({
        dropped: rule,
        keptSource: matched.sourcePath || matched.name || matched.id,
        reason: matchReason,
        similarity: score,
      })
    } else {
      kept.push(rule)
      keptMeta.push({ rule, fp, tokens, hasCjk })
    }
  }

  return {
    kept,
    duplicates,
    originalCount: ranked.length,
    keptCount: kept.length,
    droppedCount: duplicates.length,
  }
}
