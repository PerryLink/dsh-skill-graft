export interface StandardSchemaV1<Output = unknown> {
  readonly '~standard': {
    readonly version: 1
    readonly vendor: string
    readonly validate: (
      value: unknown,
    ) => { readonly value: Output } | { readonly issues: ReadonlyArray<{ readonly message: string; readonly path?: ReadonlyArray<PropertyKey> }> }
  }
}

export const name: 'perrylink-skill-graft'
export const inject: readonly string[]
export const provide: readonly ['perrylinkSkillGraft']
export const schema: StandardSchemaV1<GraftConfig>

export interface GraftSkillEntry {
  name: string
  source?: string
  sourceType: 'github' | 'skills-sh' | 'clawhub' | 'local' | 'claude-plugin' | 'cursor-mdc' | string
  skillDir: string
  entryFile?: string
  trustTier: 'quarantined' | 'sandboxed' | 'trusted'
  archetype?: string
  hasScripts?: boolean
  hasMcp?: boolean
  approvedScripts?: Record<string, string>
  credentialRefs?: string[]
  graduatedBundle?: string | null
}

export interface GraftConfig {
  entries?: GraftSkillEntry[]
  lockfilePath?: string | null | false
  telemetryPath?: string | null | false
  storeRoot?: string
  dshHome?: string
  projectDir?: string
  autoHydrate?: boolean
  defaultTimeoutMs?: number
  catalogBudgetChars?: number
  graduationCallThreshold7d?: number
  graduationScriptThreshold7d?: number
  projectionStateSchema?: unknown
  volatileConfig?: Record<string, unknown> | { get: () => Record<string, unknown> }
}

/**
 * Cordis 4.0-rc.17+ (#501) service interface shape for `Services` module augmentation
 * (replacing bare `Context` augmentation).
 */
export type PerrylinkSkillGraftService = Record<string, unknown>

export interface CordisServicesExtension {
  perrylinkSkillGraft: PerrylinkSkillGraftService
}

export const GLOBAL_GUARD_SCOPE: '__global__'
export function extractSessionKey(target: unknown): string | null
export function tokenizeCommandArgs(rawArgs?: string): string[]
export function provideServiceCompat(ctx: unknown, serviceName: string, serviceValue: Record<string, unknown>): () => void
export function combineAbortSignals(signals: Array<AbortSignal | undefined | null>): { signal: AbortSignal | undefined; dispose: () => void }
export function isAbortCancellation(error: unknown, parentSignal?: AbortSignal): boolean
export function toErrorMessage(value: unknown): string
export function rankSkillsBm25<T extends { name: string; description?: string }>(skills: T[], query: string): Array<{ item: T; score: number }>
export function writeFileAtomic(targetPath: string, payload: string, mode?: number): Promise<void>
export function apply(ctx: unknown, config?: GraftConfig): PerrylinkSkillGraftService
export function buildGraftTools(service: Record<string, unknown>, ctx?: unknown): Array<Record<string, unknown>>
export function computeSkillFolderHash(rootDir: string): Promise<{ computedHash: string; fileCount: number; totalBytes: number }>
export function auditSkillDirectory(rootDir: string, options?: { sourceType?: string }): Promise<Record<string, unknown>>
export function resolveDefaultHomeLockfile(dshHome?: string): string
export function admitSkillToStore(opts: Record<string, unknown>): Promise<Record<string, unknown>>
export function loadEntriesFromLockfile(lockfilePath: string): Promise<GraftSkillEntry[]>
export function gcOrphanStoreDirs(options?: {
  storeRoot?: string
  lockfilePath?: string | null | false
  dshHome?: string
  activeEntries?: GraftSkillEntry[]
  dryRun?: boolean
}): Promise<{
  ok: true
  dryRun: boolean
  storeRoot: string
  keptCount: number
  removedCount: number
  removedHashes: string[]
  freedBytes: number
}>
export function buildGitEnv(baseEnv?: Record<string, string | undefined>, platform?: string): Record<string, string>
export function importFromSkillsSh(rawSpec: string, opts?: Record<string, unknown>): Promise<Record<string, unknown>>
export function importFromClawHub(rawSpec: string, opts?: Record<string, unknown>): Promise<Record<string, unknown>>
export function importFromSource(rawSpec: string, opts?: Record<string, unknown>): Promise<Record<string, unknown>>
export function graduateSkillToNativeBundle(opts: Record<string, unknown>): Promise<Record<string, unknown>>
export function discoverTraeRules(projectDir: string): Promise<Array<Record<string, unknown>>>
export function discoverWindsurfRules(projectDir: string): Promise<Array<Record<string, unknown>>>
export function isMcpSkillResource(resource: unknown): boolean
export function discoverMcpSkills(mcpClient: unknown, options?: { serverName?: string; cursor?: string }): Promise<Array<Record<string, unknown>>>
export function fetchMcpSkillDocument(mcpClient: unknown, uri: string, options?: { maxBytes?: number; fallbackName?: string }): Promise<Record<string, unknown>>
export function materializeMcpSkillToStore(mcpClient: unknown, uri: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>
export const DROPPED_FIELD_SEVERITY: Readonly<Record<string, 'critical' | 'warning' | 'info'>>
export const DROPPED_FIELD_HINTS: Readonly<Record<string, string>>
export function lintSkillRuntimeCompatibility(
  body: string,
  options?: { hasScripts?: boolean; ptcMode?: boolean; archetype?: string },
): {
  findings: Array<{ code: string; severity: string; ruleId?: string; message: string }>
  windowsPortability: 'clean' | 'needs-shim' | 'posix-only'
  hasPtcTimeoutRisk: boolean
}
