export type Theme = 'light' | 'dark'
export type Tab = 'components' | 'type' | 'page'
export type Size = 'phone' | 'tablet' | 'desktop'
export type Mode = { theme: Theme; world: string | null; size?: Size | null }

export type ShadowValue = { color: string; offsetX: string; offsetY: string; blur: string; spread: string }
export type TokenValue = string | number | string[] | number[] | ShadowValue

export type Token = {
  $value: TokenValue
  $type?: string
  $description?: string
  $extensions?: Record<string, unknown>
}
export type Tokens = Record<string, unknown>
export type FlatToken = { path: string; type: string; token: Token }

/** Parent → preview frame. */
export type PreviewState = { kind: 'style-studio'; css: string; tab: Tab; theme: Theme; world: string | null; outline: string[] }

export type DiffLine = { kind: 'same' | 'add' | 'remove' | 'gap'; text: string }
export type FileDiff = { path: string; added: number; removed: number; lines: DiffLine[] }

export type By = 'you' | 'claude'
export type Change = { path: string; type: string; before: Token | null; after: Token | null }
export type HistoryEntry = { id: string; at: string; by: By; label: string; changes: Change[] }
export type Version = { n: number; at: string; note: string; by: By }
export type Experiment = {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  /** The site it was imported from, if any. It can still be pushed anywhere. */
  siteId: string | null
  forkedFrom: { id: string; name: string; version: number | null } | null
  versions: Version[]
}
export type OpenExperiment = Experiment & { tokens: Tokens; latest: Tokens; history: HistoryEntry[] }

export type Site = {
  id: string
  name: string
  /** A local clone's folder, or a git URL the app clones into its own cache. */
  repo: string
  branch: string
  tokensPath: string
  /** Optional command that rebuilds committed files, run in the push's checkout. */
  build: string
  url: string
  push: 'pr' | 'main'
}

export type Origin = { experiment: string; experimentId: string; version: number; at: string; push: string }
export type MetaPush = { id: string; at: string; experiment: string; experimentId: string; version: number; elements: string[]; basedOn: string }
export type SiteMeta = { tokens: Record<string, Origin>; pushes: MetaPush[] }
export type SiteState = { commit: string; tokens: Tokens; text: string; meta: SiteMeta; metaText: string }

export type Conflict = {
  path: string
  type: string
  usedBy: string[]
  missing: boolean
  mode: Mode
  mine: TokenValue
  theirs: TokenValue | null
  affects: string[]
}
export type Choice = 'bring' | 'keep'
export type PushRequest = { experimentId: string; siteId: string; whole: boolean; paths: string[]; choices: Record<string, Choice> }
export type PushPlan = {
  commit: string
  conflicts: Conflict[]
  problems: string[]
  removed: string[]
  written: string[]
  diff: FileDiff | null
  message: string
  tokens: Tokens
}
export type PushRecord = MetaPush & {
  siteId: string
  site: string
  commit: string
  mode: Site['push']
  branch: string
  prUrl: string | null
  /** Set when the branch was pushed but the pull request could not be opened. */
  prError: string | null
}
export type Deploy = { state: 'pushed' | 'deploying' | 'live' | 'preview' | 'failed' | 'unknown'; url: string | null; log: string | null; detail?: string }

export type Compare = { kind: 'site' } | { kind: 'experiment'; id: string }
export type Ui = {
  experimentId: string | null
  siteId: string | null
  compare: Compare
  view: 'draft' | 'split' | 'flip'
  size: Size | 'all'
  theme: Theme
  tab: Tab
  /** A push Claude has filled in, waiting for a person to review it. */
  prepared: Omit<PushRequest, 'experimentId'> | null
}
export type Snapshot = { experiments: Experiment[]; sites: Site[]; ui: Ui; pushes: PushRecord[]; library: string }
export type StudioEvent = { kind: 'draft'; experimentId: string; by: By } | { kind: 'library' } | { kind: 'ui'; by: By }
