/**
 * @module dsh-skill-graft/normalizer/section-chunker
 * Splits long external SKILL.md bodies (> 6,000 chars) into an index <= 4,000 chars
 * plus on-demand sections to prevent DSH's 8,192-char compaction tool-result pruner
 * from slicing away middle instructions.
 *
 * Fenced code blocks (``` / ~~~) are tracked with a state machine so headings inside code
 * never become sections, sections never end mid-fence, and the fallback window path never
 * hard-cuts a fence or a UTF-16 surrogate pair.
 */

export const CHUNK_TRIGGER_CHARS = 6000
export const INDEX_BUDGET_CHARS = 4000

function slugifyHeading(title, idx) {
  const slug = String(title ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return slug ? `s${idx}-${slug}` : `s${idx}`
}

/**
 * CommonMark-style fenced code tracker (``` / ~~~).
 * - 0-3 leading spaces allowed
 * - closing fence must use the same character and be at least as long as the opener,
 *   with only whitespace after it (so nested 3-backtick content cannot close a 4-backtick fence)
 * - a backtick fence's info string may not contain a backtick
 *`feed(line)` returns `{ lineInFence, inFence }`: `lineInFence` marks every line that belongs
 * to a fence (opener, interior, closer); `inFence` is the state after processing the line.
 */
function createFenceTracker() {
  let fence = null // { char: '`' | '~', length: number }
  return {
    /** @param {string} line */
    feed(line) {
      const match = String(line).match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
      if (fence) {
        if (match && match[1][0] === fence.char && match[1].length >= fence.length && match[2].trim() === '') {
          fence = null
          return { lineInFence: true, inFence: false }
        }
        return { lineInFence: true, inFence: true }
      }
      if (match) {
        if (match[1][0] === '`' && match[2].includes('`')) {
          return { lineInFence: false, inFence: false }
        }
        fence = { char: match[1][0], length: match[1].length }
        return { lineInFence: true, inFence: true }
      }
      return { lineInFence: false, inFence: false }
    },
  }
}

const HEADING_RE = /^ {0,3}(#{2,3})[ \t]+(.+)$/

/**
 * Parse Markdown body into top-level preamble + `##` / `###` sections.
 * Headings inside fenced code blocks are preserved as code and never start a new section.
 * @param {string} body
 */
export function splitMarkdownSections(body) {
  const text = String(body ?? '').replace(/\r\n/g, '\n')
  const lines = text.split('\n')
  const sections = []
  let curTitle = 'Overview'
  let curLines = []
  let idx = 0
  const fences = createFenceTracker()

  const flush = () => {
    const content = curLines.join('\n').trim()
    if (content.length > 0) {
      sections.push({
        id: slugifyHeading(curTitle, idx++),
        title: curTitle,
        chars: content.length,
        content,
      })
    }
  }

  for (const line of lines) {
    const { lineInFence } = fences.feed(line)
    if (!lineInFence) {
      const headingMatch = line.match(HEADING_RE)
      if (headingMatch) {
        flush()
        curTitle = headingMatch[2].trim()
        curLines = [line]
        continue
      }
    }
    curLines.push(line)
  }
  flush()
  return sections
}

const FALLBACK_CHUNK_WINDOW_CHARS = 3500

/**
 * Split a long single line into <= maxChars pieces without separating a UTF-16 surrogate pair.
 * @param {string} line
 * @param {number} maxChars
 */
function splitLongLine(line, maxChars) {
  const limit = Math.max(1, maxChars)
  const pieces = []
  let start = 0
  while (start < line.length) {
    let end = Math.min(start + limit, line.length)
    if (end < line.length) {
      const prev = line.charCodeAt(end - 1)
      const next = line.charCodeAt(end)
      if (prev >= 0xd800 && prev <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
        end += 1
      }
    }
    pieces.push(line.slice(start, end))
    start = end
  }
  return pieces
}

/**
 * Truncate to a UTF-16 code-unit budget without splitting a surrogate pair.
 * @param {string} text
 * @param {number} maxChars
 */
function safeSlice(text, maxChars) {
  const value = String(text ?? '')
  if (maxChars <= 0) return ''
  if (value.length <= maxChars) return value
  let end = maxChars
  const prev = value.charCodeAt(end - 1)
  const next = value.charCodeAt(end)
  if (prev >= 0xd800 && prev <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) end -= 1
  return value.slice(0, Math.max(0, end))
}

/**
 * Fallback paragraph/window chunker for long documents without `##`/`###` headings.
 * Fence-aware: a fenced block is kept intact (and in its own chunk when preceded by prose),
 * so no chunk boundary falls inside a fence; plain long lines are split at safe boundaries.
 * @param {string} text
 */
function splitByFallbackWindow(text) {
  const normalized = String(text ?? '').replace(/\r\n/g, '\n')
  const rawLines = normalized.split('\n')
  const fences = createFenceTracker()
  const chunks = []
  let current = []
  let currentChars = 0
  let idx = 0

  const flush = () => {
    const content = current.join('\n').trim()
    current = []
    currentChars = 0
    if (!content) return
    chunks.push({
      id: `sec-${idx + 1}`,
      title: `Part ${idx + 1}`,
      chars: content.length,
      content,
    })
    idx += 1
  }

  const append = (line, lineLen) => {
    const hasExisting = current.length > 0
    current.push(line)
    currentChars += lineLen + (hasExisting ? 1 : 0)
  }

  let wasInFence = false
  for (const rawLine of rawLines) {
    const state = fences.feed(rawLine)
    if (!wasInFence) {
      const startsFenceBlock = state.lineInFence
      if (startsFenceBlock) {
        // Keep each fenced block in its own chunk so prose never shares a chunk with code.
        if (currentChars > 0) flush()
      } else if (currentChars > 0 && currentChars + rawLine.length + 1 > FALLBACK_CHUNK_WINDOW_CHARS) {
        flush()
      }
      if (!startsFenceBlock && rawLine.length > FALLBACK_CHUNK_WINDOW_CHARS) {
        if (currentChars > 0) flush()
        for (const piece of splitLongLine(rawLine, FALLBACK_CHUNK_WINDOW_CHARS)) {
          append(piece, piece.length)
          flush()
        }
        wasInFence = state.inFence
        continue
      }
    }
    append(rawLine, rawLine.length)
    wasInFence = state.inFence
  }
  flush()
  return chunks
}

/**
 * Build either the full body (when <= 6,000 chars) or a compaction-safe section index (<= 4,000 chars).
 * Falls back to fence-aware paragraph/window chunking when a long document has no `##` / `###` headings.
 * @param {string} skillName
 * @param {string} body
 */
export function buildCompactionSafeBody(skillName, body) {
  const text = String(body ?? '')
  let sections = splitMarkdownSections(text)

  if (text.length <= CHUNK_TRIGGER_CHARS) {
    return {
      chunked: false,
      totalChars: text.length,
      renderedBody: text,
      sections,
    }
  }

  if (sections.length <= 1) {
    sections = splitByFallbackWindow(text)
  }
  if (sections.length <= 1) {
    return {
      chunked: false,
      totalChars: text.length,
      renderedBody: text,
      sections,
    }
  }

  const header = [
    `[dsh-skill-graft: Section-chunked skill (${text.length} chars > ${CHUNK_TRIGGER_CHARS} compaction-safe limit)]`,
    `Use \`graft_read_section({ name: "${skillName}", sectionId })\` to load any section on demand.`,
    '',
    '## Section Index',
    ...sections.map((s) => `- \`${s.id}\`: ${s.title} (${s.chars} chars)`),
    '',
  ].join('\n')

  const overview = sections[0]?.content ?? ''
  const remaining = Math.max(0, INDEX_BUDGET_CHARS - header.length - 40)
  const preview =
    overview.length <= remaining
      ? overview
      : `${safeSlice(overview, Math.max(0, remaining - 30))}\n...(truncated; read \`${sections[0].id}\`)`

  const renderedBody = safeSlice(`${header}## Overview Preview\n${preview}`, INDEX_BUDGET_CHARS)

  return {
    chunked: true,
    totalChars: text.length,
    renderedBody,
    sections,
  }
}

/**
 * v0.2.0 public alias for the section chunker.
 * @param {string} body
 * @param {string} skillName
 */
export function chunkSkillBody(body, skillName) {
  return buildCompactionSafeBody(skillName, body)
}
