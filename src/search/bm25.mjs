/**
 * @module dsh-skill-graft/search/bm25
 * Zero-dependency BM25 + field-weighted search scorer for `graft_search`.
 * Supports English/kebab/snake tokenization and CJK unigram+bigram indexing.
 */

const K1 = 1.2
const B = 0.75

/**
 * Tokenize ASCII words (splitting camelCase/kebab/snake) and CJK unigrams/bigrams.
 * @param {string} text
 * @returns {string[]}
 */
export function tokenizeText(text) {
  const raw = String(text ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
  const tokens = []
  const asciiMatches = raw.match(/[a-z0-9]+/g)
  if (asciiMatches) {
    for (const m of asciiMatches) {
      if (m.length >= 1) tokens.push(m)
    }
  }
  const cjkRuns = raw.match(/[\u4e00-\u9fff]+/g)
  if (cjkRuns) {
    for (const run of cjkRuns) {
      for (let i = 0; i < run.length; i++) {
        tokens.push(run[i])
        if (i + 1 < run.length) tokens.push(run.slice(i, i + 2))
      }
    }
  }
  return tokens
}

function buildTermFreq(tokens) {
  const tf = new Map()
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1)
  return tf
}

/**
 * Rank grafted skills against a natural-language or keyword query using field-weighted BM25.
 *
 * @template {{ name: string, description?: string, metadata?: { archetype?: string, sourceType?: string } }} T
 * @param {T[]} skills
 * @param {string} query
 * @returns {Array<{ item: T, score: number }>}
 */
export function rankSkillsBm25(skills, query) {
  const qRaw = String(query ?? '').trim().toLowerCase()
  if (!qRaw) {
    return skills
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((skill) => ({ item: skill, score: 1 }))
  }

  const qTokens = [...new Set(tokenizeText(qRaw))]
  if (qTokens.length === 0) return []

  const docs = skills.map((skill) => {
    const nameTokens = tokenizeText(skill.name)
    const tagTokens = tokenizeText(`${skill.metadata?.archetype ?? ''} ${skill.metadata?.sourceType ?? ''}`)
    const descTokens = tokenizeText(skill.description ?? '')
    const combined = [...nameTokens, ...tagTokens, ...descTokens]
    return {
      skill,
      len: Math.max(1, combined.length),
      nameTf: buildTermFreq(nameTokens),
      tagTf: buildTermFreq(tagTokens),
      descTf: buildTermFreq(descTokens),
      allTerms: new Set(combined),
    }
  })

  const N = docs.length
  const avgLen = docs.reduce((acc, d) => acc + d.len, 0) / Math.max(1, N)

  // Document frequency per query token
  const df = new Map()
  for (const qt of qTokens) {
    let count = 0
    for (const d of docs) {
      if (d.allTerms.has(qt)) count++
    }
    df.set(qt, count)
  }

  const scored = []
  for (const d of docs) {
    let score = 0
    for (const qt of qTokens) {
      const docFreq = df.get(qt) ?? 0
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5))
      const weightedTf =
        (d.nameTf.get(qt) ?? 0) * 3.0 +
        (d.tagTf.get(qt) ?? 0) * 2.0 +
        (d.descTf.get(qt) ?? 0) * 1.0
      if (weightedTf > 0) {
        score += idf * ((weightedTf * (K1 + 1)) / (weightedTf + K1 * (1 - B + B * (d.len / avgLen))))
      }
    }

    // Bonus for exact phrase / prefix match on skill name or description
    const nameLower = d.skill.name.toLowerCase()
    const descLower = String(d.skill.description ?? '').toLowerCase()
    if (nameLower === qRaw) score += 10
    else if (nameLower.includes(qRaw)) score += 4
    else if (descLower.includes(qRaw)) score += 1.5

    if (score > 0) {
      scored.push({ item: d.skill, score: Math.round(score * 1000) / 1000 })
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
  return scored
}
