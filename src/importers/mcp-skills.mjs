/**
 * @module dsh-skill-graft/importers/mcp-skills
 * Zero-dependency Skills-over-MCP (`skill://`) discovery, fetch, and security-gated store admission.
 * Supports standard MCP clients exposing `listResources`/`readResource` or JSON-RPC `request()`.
 */

import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { parseSkillDocument, toKebabCase } from '../normalizer/frontmatter.mjs'
import { admitSkillToStore } from '../lockfile/store.mjs'

const DEFAULT_MAX_SKILL_BYTES = 512 * 1024

/**
 * Determine whether an MCP resource descriptor represents a portable Agent Skill.
 * Matches `skill://` URIs or Markdown resources annotated with `x-skill: true`.
 * @param {any} resource
 */
export function isMcpSkillResource(resource) {
  if (!resource || typeof resource !== 'object') return false
  const uri = typeof resource.uri === 'string' ? resource.uri.trim() : ''
  if (!uri) return false
  if (uri.toLowerCase().startsWith('skill://')) return true
  const mime = typeof resource.mimeType === 'string' ? resource.mimeType.toLowerCase() : ''
  const isMd = mime === 'text/markdown' || mime === 'text/x-markdown'
  const annotated = resource['x-skill'] === true || resource.annotations?.['x-skill'] === true
  return isMd && annotated
}

function deriveSkillNameFromUri(uri, fallback = 'mcp-skill') {
  const cleaned = String(uri ?? '')
    .replace(/^skill:\/\//i, '')
    .replace(/\/SKILL\.md$/i, '')
    .replace(/\.md$/i, '')
    .replace(/[?#].*$/, '')
  const parts = cleaned.split('/').filter(Boolean)
  const leaf = parts[parts.length - 1] || fallback
  return toKebabCase(leaf, fallback)
}

async function callListResources(mcpClient, options = {}) {
  if (!mcpClient || typeof mcpClient !== 'object') {
    throw new TypeError('mcpClient must be an object implementing listResources() or request()')
  }
  if (typeof mcpClient.listResources === 'function') {
    const res = await mcpClient.listResources(options.cursor ? { cursor: options.cursor } : {})
    return Array.isArray(res) ? res : (res?.resources ?? [])
  }
  if (typeof mcpClient.request === 'function') {
    const res = await mcpClient.request({
      method: 'resources/list',
      params: options.cursor ? { cursor: options.cursor } : {},
    })
    return Array.isArray(res) ? res : (res?.resources ?? [])
  }
  throw new TypeError('mcpClient does not implement listResources() or request()')
}

async function callReadResource(mcpClient, uri) {
  if (!mcpClient || typeof mcpClient !== 'object') {
    throw new TypeError('mcpClient must be an object implementing readResource() or request()')
  }
  if (typeof mcpClient.readResource === 'function') {
    return await mcpClient.readResource({ uri })
  }
  if (typeof mcpClient.request === 'function') {
    return await mcpClient.request({
      method: 'resources/read',
      params: { uri },
    })
  }
  throw new TypeError('mcpClient does not implement readResource() or request()')
}

/**
 * Discover `skill://` and `x-skill`-annotated resources exposed by an MCP server.
 * @param {any} mcpClient
 * @param {{ serverName?: string, cursor?: string }} [options]
 */
export async function discoverMcpSkills(mcpClient, options = {}) {
  const resources = await callListResources(mcpClient, options)
  const serverName = options.serverName || 'mcp'
  const out = []

  for (const res of resources) {
    if (!isMcpSkillResource(res)) continue
    const uri = String(res.uri).trim()
    out.push({
      uri,
      name: toKebabCase(res.name || deriveSkillNameFromUri(uri)),
      description: typeof res.description === 'string' ? res.description.trim() : '',
      mimeType: typeof res.mimeType === 'string' ? res.mimeType : 'text/markdown',
      serverName,
      etag: res.etag ?? res.annotations?.etag ?? null,
    })
  }

  return out
}

/**
 * Fetch and parse one skill document from an MCP server (`resources/read`),
 * enforcing a size cap and returning a deterministic SHA-256 content hash.
 * @param {any} mcpClient
 * @param {string} uri
 * @param {{ maxBytes?: number, fallbackName?: string }} [options]
 */
export async function fetchMcpSkillDocument(mcpClient, uri, options = {}) {
  const targetUri = String(uri ?? '').trim()
  if (!targetUri) {
    return { ok: false, code: 'INVALID_URI', error: { message: 'MCP skill URI is required.' } }
  }
  const maxBytes = Number.isFinite(options.maxBytes) ? options.maxBytes : DEFAULT_MAX_SKILL_BYTES

  let response
  try {
    response = await callReadResource(mcpClient, targetUri)
  } catch (e) {
    return {
      ok: false,
      code: 'MCP_READ_FAILED',
      error: { message: e instanceof Error ? e.message : String(e) },
    }
  }

  const contents = Array.isArray(response?.contents)
    ? response.contents
    : typeof response?.text === 'string'
      ? [{ text: response.text, mimeType: response.mimeType }]
      : []

  const textChunks = []
  for (const item of contents) {
    if (typeof item?.text === 'string') {
      textChunks.push(item.text)
    } else if (typeof item?.blob === 'string') {
      textChunks.push(Buffer.from(item.blob, 'base64').toString('utf8'))
    }
  }

  const rawMarkdown = textChunks.join('\n').trim()
  if (!rawMarkdown) {
    return {
      ok: false,
      code: 'MCP_EMPTY_SKILL',
      error: { message: `MCP resource "${targetUri}" returned no text content.` },
    }
  }

  const byteLen = Buffer.byteLength(rawMarkdown, 'utf8')
  if (byteLen > maxBytes) {
    return {
      ok: false,
      code: 'MCP_SKILL_TOO_LARGE',
      error: { message: `MCP skill "${targetUri}" exceeds maxBytes (${byteLen} > ${maxBytes}).` },
    }
  }

  const contentHash = createHash('sha256').update(rawMarkdown, 'utf8').digest('hex')
  const fallbackName = options.fallbackName || deriveSkillNameFromUri(targetUri)
  const parsed = parseSkillDocument(rawMarkdown, { fallbackName })

  return {
    ok: true,
    uri: targetUri,
    name: parsed.name,
    contentHash,
    rawMarkdown,
    parsed,
    etag: response?.etag ?? null,
  }
}

/**
 * Fetch an MCP `skill://` document, run Layer 1 static security audit, and admit it
 * into the local content-addressed graft store + lockfile.
 * @param {any} mcpClient
 * @param {string} uri
 * @param {{
 *   storeRoot?: string,
 *   lockfilePath?: string,
 *   dshHome?: string,
 *   serverName?: string,
 *   maxBytes?: number,
 * }} [options]
 */
export async function materializeMcpSkillToStore(mcpClient, uri, options = {}) {
  const fetched = await fetchMcpSkillDocument(mcpClient, uri, {
    maxBytes: options.maxBytes,
  })
  if (!fetched.ok) return fetched

  const stagingDir = await mkdtemp(path.join(os.tmpdir(), 'dsh-mcp-skill-'))
  try {
    await writeFile(path.join(stagingDir, 'SKILL.md'), fetched.rawMarkdown, 'utf8')
    const admitted = await admitSkillToStore({
      sourceDir: stagingDir,
      source: fetched.uri,
      sourceType: 'mcp-skill',
      storeRoot: options.storeRoot,
      lockfilePath: options.lockfilePath,
      dshHome: options.dshHome,
    })
    if (!admitted.ok) {
      return {
        ok: false,
        code: admitted.code || 'SECURITY_BLOCKED',
        uri: fetched.uri,
        name: fetched.name,
        audit: admitted.audit,
        error: { message: `MCP skill "${fetched.name}" blocked by security gate (${admitted.audit?.securityGrade || 'BLOCKED'}).` },
      }
    }

    return {
      ok: true,
      uri: fetched.uri,
      name: admitted.name,
      contentHash: fetched.contentHash,
      audit: admitted.audit,
      admitted: [admitted],
      blocked: [],
    }
  } finally {
    await rm(stagingDir, { recursive: true, force: true }).catch(() => {})
  }
}
