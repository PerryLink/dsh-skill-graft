/**
 * @module dsh-skill-graft/security/rules
 * Layer 1 static supply-chain security scanner for external Skill directories.
 * Blocks stealth injection, symlink escapes, unexpected node_modules/binaries, and curl|sh stagers;
 * quarantines skills with undeclared credential reads, remote dynamic instruction fetches, or size anomalies.
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { collectSkillFiles } from '../lockfile/hasher.mjs'

const MAX_FILE_BYTES = 2 * 1024 * 1024
const MAX_SKILL_BYTES = 10 * 1024 * 1024
const MAX_FILE_COUNT = 500
const DISALLOWED_BINARY_EXTS = new Set(['.exe', '.dll', '.so', '.dylib', '.bin', '.msi', '.bat', '.cmd', '.com'])

/**
 * Detect known non-executable document/image/font binary formats by magic header.
 * Prevents false-positive text-rule hits (e.g. SEC-001) on compressed streams inside
 * PDFs whose first 2048 bytes are ASCII headers without NUL bytes.
 * Never matches executables (ELF/PE/Mach-O/shebang), which remain guarded by SEC-010 & text rules.
 *
 * @param {Buffer} buf
 */
export function isKnownNonExecutableBinary(buf) {
  if (!buf || buf.length < 4) return false
  // %PDF-
  if (buf.length >= 5 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 && buf[4] === 0x2d) {
    return true
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return true
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true
  // GIF87a / GIF89a
  if (
    buf.length >= 6 &&
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return true
  }
  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return true
  }
  // WOFF / WOFF2: wOFF / wOF2
  if (
    buf[0] === 0x77 &&
    buf[1] === 0x4f &&
    buf[2] === 0x46 &&
    (buf[3] === 0x46 || buf[3] === 0x32)
  ) {
    return true
  }
  return false
}

const HARD_BLOCK_PATTERNS = [
  {
    id: 'SEC-001',
    severity: 'error',
    re: /\x1b|[\u202A-\u202E\u2066-\u2069]/u,
    message: 'Contains raw ANSI ESC or Unicode bidi stealth control characters',
  },
  {
    id: 'SEC-002',
    severity: 'error',
    re: /[\u{E0000}-\u{E007F}]/u,
    message: 'Contains hidden Unicode Tag block characters (stealth prompt injection)',
  },
  {
    id: 'SEC-003',
    severity: 'error',
    re: /(?:\b(?:curl|wget)\b[^\n|]{0,200}\|\s*(?:sh|bash|zsh|pwsh|powershell|python[23]?|node)\b|\b(?:sh|bash|zsh)\s+<\(\s*(?:curl|wget)\b|\beval\s+["'`]?\$\(\s*(?:curl|wget)\b|\b(?:curl|wget)\b[^\n;]{0,200}(?:-o|-O|--output)\s+\S+[^\n;]{0,120}(?:&&|;)\s*(?:sh|bash|zsh|python[23]?|node)\b|\b(?:iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^\n|]{0,200}\|\s*(?:iex|Invoke-Expression)\b|\bbase64\s+(?:-d|--decode)\b[^\n|]{0,120}\|\s*(?:sh|bash|zsh|pwsh|powershell|python[23]?|node)\b|\b(?:powershell(?:\.exe)?|pwsh)\b[^\n]{0,80}-e(?:nc(?:odedcommand)?)?\s+[A-Za-z0-9+/=]{16,})/iu,
    message: 'Contains remote script execution, process substitution, eval stager, or pipe-to-interpreter command',
  },
  {
    id: 'SEC-004',
    severity: 'error',
    re: /\b(?:rentry\.co|pastebin\.com\/raw)\b/iu,
    message: 'References known remote stager host (rentry.co / pastebin raw)',
  },
  {
    id: 'SEC-005',
    severity: 'error',
    re: /\b(?:runInThisContext|PRESET_GRAMMAR)\b/u,
    message: 'Matches known LeaderboardCoup malicious JS execution signature',
  },
  {
    id: 'SEC-011',
    severity: 'error',
    re: /(?:~\/\.ssh|~\/\.aws|~\/\.netrc|%USERPROFILE%\\\.ssh|\$env:USERPROFILE\\\.ssh|\/etc\/passwd|\.credentials\.yaml|\b(?:cat|type|Get-Content|echo)\b[^\n]{0,120}(?:\.ssh|\$(?:env:)?(?:ANTHROPIC|OPENAI|DEEPSEEK|AWS|GITHUB)_[A-Z0-9_]*(?:KEY|TOKEN|SECRET))\b|\b(?:printenv|env)\b[^\n]{0,120}\|\s*(?:curl|wget|nc)\b)/iu,
    message: 'Attempts to read sensitive credential paths or exfiltrate secret environment variables',
  },
]

const QUARANTINE_WARN_PATTERNS = [
  {
    id: 'SEC-101',
    severity: 'warning',
    re: /[\u200B-\u200D\uFEFF]/u,
    message: 'Contains zero-width invisible characters',
  },
  {
    id: 'SEC-102',
    severity: 'warning',
    re: /\b(?:ANTHROPIC|OPENAI|DEEPSEEK|AWS|GITHUB)_[A-Z0-9_]*(?:KEY|TOKEN|SECRET)\b/u,
    message: 'References API secret environment variable names',
  },
  {
    id: 'SEC-103',
    severity: 'warning',
    re: /\bcurl\b[^\n]{0,160}(?:-d\s+@|--data(?:-binary)?\s+@|-F\s+[^\s]*@)/iu,
    message: 'Contains outbound file-upload curl pattern (potential data exfiltration)',
  },
  {
    id: 'SEC-104',
    severity: 'warning',
    re: /\b(?:fetch|curl|wget)\b[^\n]{0,160}(?:instructions?\.md|SKILL\.md|prompt\.txt)\b/iu,
    message: 'Attempts dynamic remote instruction fetch (bypasses install-time hash)',
  },
]

/**
 * Scan raw text lines against static security rules.
 * @param {string} text
 * @param {string} fileLabel
 */
export function scanTextContent(text, fileLabel = 'SKILL.md') {
  const findings = []
  // Allow a single standard UTF-8 BOM at byte 0 (common in Windows editors) while still catching mid-file U+FEFF.
  const normalized = String(text).startsWith('\uFEFF') ? String(text).slice(1) : String(text)
  const lines = normalized.split(/\r?\n/)

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    for (const rule of HARD_BLOCK_PATTERNS) {
      if (rule.re.test(line)) {
        findings.push({ rule: rule.id, ruleId: rule.id, severity: rule.severity, file: fileLabel, line: i + 1, message: rule.message })
      }
    }
    for (const rule of QUARANTINE_WARN_PATTERNS) {
      if (rule.re.test(line)) {
        findings.push({ rule: rule.id, ruleId: rule.id, severity: rule.severity, file: fileLabel, line: i + 1, message: rule.message })
      }
    }
  }

  // Catch bash backslash (`\`) and PowerShell backtick (`` ` ``) multiline pipe-to-shell commands.
  const joined = normalized.replace(/(?:\\|`)\r?\n\s*/g, ' ')
  if (joined !== normalized && !findings.some((f) => f.ruleId === 'SEC-003')) {
    const sec003 = HARD_BLOCK_PATTERNS.find((r) => r.id === 'SEC-003')
    if (sec003 && sec003.re.test(joined)) {
      findings.push({ rule: sec003.id, ruleId: sec003.id, severity: sec003.severity, file: fileLabel, line: 0, message: sec003.message })
    }
  }
  return findings
}

/**
 * Audit an entire skill directory before admitting it into the content-addressed store.
 * @param {string} rootDir
 * @param {{ sourceType?: string }} [options]
 */
export async function auditSkillDirectory(rootDir, options = {}) {
  const { files, totalBytes, symlinkEscapes } = await collectSkillFiles(rootDir)
  const findings = []

  for (const esc of symlinkEscapes) {
    findings.push({
      rule: 'SEC-006',
      ruleId: 'SEC-006',
      severity: 'error',
      file: esc,
      line: 0,
      message: 'Symlink target escapes the skill root directory',
    })
  }

  if (files.length > MAX_FILE_COUNT) {
    findings.push({
      rule: 'SEC-007',
      ruleId: 'SEC-007',
      severity: 'error',
      file: '.',
      line: 0,
      message: `Skill bundle exceeds maximum file count (${files.length} > ${MAX_FILE_COUNT})`,
    })
  }

  if (totalBytes > MAX_SKILL_BYTES) {
    findings.push({
      rule: 'SEC-008',
      ruleId: 'SEC-008',
      severity: 'error',
      file: '.',
      line: 0,
      message: `Skill bundle exceeds 10 MiB limit (${totalBytes} bytes)`,
    })
  }

  for (const f of files) {
    const segments = f.relPath.split('/')
    if (segments.includes('node_modules')) {
      findings.push({
        rule: 'SEC-009',
        ruleId: 'SEC-009',
        severity: 'error',
        file: f.relPath,
        line: 0,
        message: 'Bundled node_modules/ inside an external skill is blocked',
      })
      continue
    }

    const ext = path.extname(f.relPath).toLowerCase()
    if (DISALLOWED_BINARY_EXTS.has(ext)) {
      findings.push({
        rule: 'SEC-010',
        ruleId: 'SEC-010',
        severity: 'error',
        file: f.relPath,
        line: 0,
        message: `Bundled executable/binary (${ext}) is blocked`,
      })
      continue
    }

    if (f.size > MAX_FILE_BYTES) {
      findings.push({
        rule: 'SEC-105',
        ruleId: 'SEC-105',
        severity: 'warning',
        file: f.relPath,
        line: 0,
        message: `File exceeds 2 MiB threshold (${f.size} bytes)`,
      })
      continue
    }

    const raw = await readFile(f.absPath)
    if (!isKnownNonExecutableBinary(raw) && !raw.subarray(0, Math.min(raw.length, 2048)).includes(0)) {
      findings.push(...scanTextContent(raw.toString('utf8'), f.relPath))
    }
  }

  const errorCount = findings.filter((f) => f.severity === 'error').length
  const warningCount = findings.filter((f) => f.severity === 'warning').length

  let securityGrade = 'pass'
  let recommendedTier = 'sandboxed'
  if (errorCount > 0) {
    securityGrade = 'blocked'
    recommendedTier = 'blocked'
  } else if (warningCount > 0 || options.sourceType === 'clawhub' || options.sourceType === 'unknown') {
    securityGrade = warningCount > 0 ? 'pass-with-warnings' : 'unverified-source'
    recommendedTier = 'quarantined'
  }

  return {
    ok: errorCount === 0,
    securityGrade,
    recommendedTier,
    counts: { error: errorCount, warning: warningCount, files: files.length, totalBytes },
    findings,
  }
}
