/**
 * @module dsh-skill-graft/normalizer/section-chunker
 * Splits long external SKILL.md bodies (> 6,000 chars) into an index <= 4,000 chars
 * plus on-demand sections to prevent DSH's 8,192-char compaction tool-result pruner
 * from slicing away middle instructions.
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
 * Parse Markdown body into top-level preamble + `##` / `###` sections.
 * @param {string} body
 */
export function splitMarkdownSections(body) {
  const text = String(body ?? '').replace(/\r\n/g, '\n')
  const lines = text.split('\n')
  const sections = []
  let curTitle = 'Overview'
  let curLines = []
  let idx = 0

  for (const line of lines) {
    const headingMatch = line.match(/^(#{2,3})\s+(.+)$/)
    if (headingMatch) {
      const content = curLines.join('\n').trim()
      if (content.length > 0) {
        sections.push({
          id: slugifyHeading(curTitle, idx++),
          title: curTitle,
          chars: content.length,
          content,
        })
      }
      curTitle = headingMatch[2].trim()
      curLines = [line]
    } else {
      curLines.push(line)
    }
  }

  const tail = curLines.join('\n').trim()
  if (tail.length > 0) {
    sections.push({
      id: slugifyHeading(curTitle, idx++),
      title: curTitle,
      chars: tail.length,
      content: tail,
    })
  }

  return sections
}

const FALLBACK_CHUNK_WINDOW_CHARS = 3500

function splitByFallbackWindow(text) {
  const paragraphs = text.split(/\n{2,}/)
  const chunks = []
  let current = ''
  let idx = 0

  const flush = () => {
    const trimmed = current.trim()
    if (!trimmed) return
    chunks.push({
      id: `sec-${idx + 1}`,
      title: `Part ${idx + 1}`,
      chars: trimmed.length,
      content: trimmed,
    })
    idx++
    current = ''
  }

  for (const para of paragraphs) {
    if (para.length > FALLBACK_CHUNK_WINDOW_CHARS) {
      flush()
      for (let off = 0; off < para.length; off += FALLBACK_CHUNK_WINDOW_CHARS) {
        current = para.slice(off, off + FALLBACK_CHUNK_WINDOW_CHARS)
        flush()
      }
      continue
    }
    if (current.length > 0 && current.length + para.length + 2 > FALLBACK_CHUNK_WINDOW_CHARS) {
      flush()
    }
    current = current ? `${current}\n\n${para}` : para
  }
  flush()
  return chunks
}

/**
 * Build either the full body (when <= 6,000 chars) or a compaction-safe section index (<= 4,000 chars).
 * Falls back to paragraph/window chunking when a long document has no `##` / `###` headings.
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
      : `${overview.slice(0, Math.max(0, remaining - 30))}\n...(truncated; read \`${sections[0].id}\`)`

  const renderedBody = `${header}## Overview Preview\n${preview}`.slice(0, INDEX_BUDGET_CHARS)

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
