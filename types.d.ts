export const name: 'perrylink-skill-graft'
export const inject: {
  readonly optional: readonly [
    'skills',
    'tools',
    'commands',
    'workingDirectory',
    'sessionProjections',
    'systemPrompt',
    'userQuestions',
    'credentials',
    'subprocess',
    'jobs',
    'agents',
  ]
}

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
  lockfilePath?: string
  storeRoot?: string
  dshHome?: string
  autoHydrate?: boolean
  volatileConfig?: Record<string, unknown>
}

export function apply(ctx: unknown, config?: GraftConfig): Record<string, unknown>
export function buildGraftTools(service: Record<string, unknown>, ctx?: unknown): Array<Record<string, unknown>>
export function computeSkillFolderHash(rootDir: string): Promise<{ computedHash: string; fileCount: number; totalBytes: number }>
export function auditSkillDirectory(rootDir: string, options?: { sourceType?: string }): Promise<Record<string, unknown>>
export function admitSkillToStore(opts: Record<string, unknown>): Promise<Record<string, unknown>>
export function loadEntriesFromLockfile(lockfilePath: string): Promise<GraftSkillEntry[]>
export function importFromSkillsSh(rawSpec: string, opts?: Record<string, unknown>): Promise<Record<string, unknown>>
export function importFromClawHub(rawSpec: string, opts?: Record<string, unknown>): Promise<Record<string, unknown>>
export function importFromSource(rawSpec: string, opts?: Record<string, unknown>): Promise<Record<string, unknown>>
export function graduateSkillToNativeBundle(opts: Record<string, unknown>): Promise<Record<string, unknown>>
