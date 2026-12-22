import type { Item } from './changes'
import type { SourceIndex } from './css'

export type { Use } from './css'

export type Theme = 'light' | 'dark'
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

export type DiffLine = { kind: 'same' | 'add' | 'remove' | 'gap'; text: string }
export type FileDiff = { path: string; added: number; removed: number; lines: DiffLine[] }

/** An element someone edited. `key` is its rule in the site's CSS when it has one. */
export type Touch = { key: string; label: string; page: string }
/** Who made an edit, what it was, and the element it was made from. */
export type EditNote = { by?: By; label?: string; touched?: Record<string, Touch> }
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
  /** Which element each shared token was last changed from, so changes can be listed the way they were made. */
  touched?: Record<string, Touch>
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

export type SitePage = { path: string; title: string; main: boolean }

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
export type PushRequest = { experimentId: string; siteId: string; paths: string[]; choices: Record<string, Choice> }
export type PushPlan = {
  commit: string
  /** The pull request this would be added to, when an earlier one is still open. */
  joins: string | null
  conflicts: Conflict[]
  /** Ticked styles the site has changed since the draft last caught up, compared with what it has now. */
  moved: Record<string, Item>
  problems: string[]
  written: string[]
  diffs: FileDiff[]
  message: string
  tokens: Tokens
}
export type PushRecord = MetaPush & {
  /** Tokens as they were pushed, to tell what is still waiting to be merged. */
  sent?: Record<string, Token>
  siteId: string
  site: string
  commit: string
  mode: Site['push']
  branch: string
  prUrl: string | null
  /** Set once the pull request is no longer open. */
  done?: 'MERGED' | 'CLOSED'
  /** Set when the branch was pushed but the pull request could not be opened. */
  prError: string | null
}
export type Deploy = { state: 'pushed' | 'deploying' | 'live' | 'preview' | 'failed' | 'unknown'; url: string | null; log: string | null; detail?: string }

export type Ui = {
  experimentId: string | null
  siteId: string | null
  /** A page of the site ("/podcast"), or one of the samples ("sample:components"). */
  page: string
  size: Size
  theme: Theme
  /** Changes ticked to be pushed, by token. */
  ticked: string[]
}
export type Snapshot = { experiments: Experiment[]; sites: Site[]; ui: Ui; pushes: PushRecord[]; library: string }
export type OpenedSite = { experimentId: string; state: SiteState; sources: SourceIndex }
export type StudioEvent =
  | { kind: 'draft'; experimentId: string; by: By }
  | { kind: 'library' }
  | { kind: 'ui'; by: By }
  /** Something only a window can do, because only it has the page open. */
  | { kind: 'ask'; window: string; id: string; action: string; args: Record<string, unknown> }
