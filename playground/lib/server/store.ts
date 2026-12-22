import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { applyChanges, changesBetween } from '../../../scripts/lib/elements.mjs'
import { serialize, validate } from '../../../scripts/lib/tokens.mjs'
import type { By, Change, Experiment, HistoryEntry, OpenExperiment, PushRecord, Site, Snapshot, Tokens, Ui } from '../types'
import { emit } from './bus'

/** An error whose message is meant for the person using the app. */
export class Problem extends Error {
  constructor(message: string, public details: string[] = [], public status = 400) { super(message) }
}

/* Where things are kept. The app's folder is fixed; the library inside it can be moved. */
const HOME = process.env.STYLE_STUDIO_HOME ?? path.join(homedir(), 'Library/Application Support/Style Studio')
const SETTINGS = path.join(HOME, 'settings.json')
export const CACHE = path.join(HOME, 'cache')

function readJson<T>(file: string, fallback: T): T {
  if (!existsSync(file)) return fallback
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T
  } catch (e) {
    throw new Problem(`${file} can’t be read: ${(e as Error).message}`, [], 500)
  }
}
/** Written beside the file and moved into place, so a crash can't leave half a file. */
function write(file: string, text: string) {
  mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.${randomBytes(4).toString('hex')}.tmp`
  writeFileSync(temporary, text)
  renameSync(temporary, file)
}
const writeJson = (file: string, value: unknown) => write(file, `${JSON.stringify(value, null, 2)}\n`)

export const libraryDir = () => readJson<{ library?: string }>(SETTINGS, {}).library ?? path.join(HOME, 'library')
const inLibrary = (...parts: string[]) => path.join(libraryDir(), ...parts)

/** Points the app at another folder. Moves nothing: an existing library there is opened as it is. */
export function setLibraryDir(dir: string) {
  const full = dir.replace(/^~(?=\/)/, homedir())
  if (!path.isAbsolute(full)) throw new Problem('Give the full path to the folder, starting with / or ~.')
  mkdirSync(full, { recursive: true })
  writeJson(SETTINGS, { ...readJson(SETTINGS, {}), library: full })
  seed()
  emit({ kind: 'library' })
}

const now = () => new Date().toISOString()
export const newId = (name = '') => `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'x'}-${randomBytes(3).toString('hex')}`

/* ─────────────── Experiments ─────────────── */

const dirOf = (id: string) => {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Problem('That experiment doesn’t exist.', [], 404)
  const dir = inLibrary('experiments', id)
  if (!existsSync(path.join(dir, 'experiment.json'))) throw new Problem('That experiment doesn’t exist.', [], 404)
  return dir
}
const metaOf = (id: string) => readJson<Experiment>(path.join(dirOf(id), 'experiment.json'), null as never)
const saveMeta = (meta: Experiment) => writeJson(inLibrary('experiments', meta.id, 'experiment.json'), meta)
export const draftOf = (id: string) => readJson<Tokens>(path.join(dirOf(id), 'tokens.json'), {})
const historyOf = (id: string) => readJson<HistoryEntry[]>(path.join(dirOf(id), 'history.json'), [])

export function versionTokens(id: string, n: number): Tokens {
  const file = path.join(dirOf(id), 'versions', `${Number(n)}.json`)
  if (!existsSync(file)) throw new Problem(`There is no version ${n}.`, [], 404)
  return readJson<Tokens>(file, {})
}

export function listExperiments(): Experiment[] {
  const root = inLibrary('experiments')
  if (!existsSync(root)) return []
  return readdirSync(root).filter((id) => existsSync(path.join(root, id, 'experiment.json'))).map(metaOf)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function openExperiment(id: string): OpenExperiment {
  const meta = metaOf(id)
  return { ...meta, tokens: draftOf(id), latest: versionTokens(id, meta.versions.at(-1)!.n), history: historyOf(id) }
}

const check = (tokens: Tokens, what = 'That change can’t be used.') => {
  const problems = validate(tokens) as string[]
  if (problems.length) throw new Problem(what, problems, 422)
}
const named = (name: string) => {
  const clean = String(name ?? '').trim().slice(0, 80)
  if (!clean) throw new Problem('Give the experiment a name.')
  return clean
}

export function createExperiment(name: string, tokens: Tokens, options: Partial<Pick<Experiment, 'siteId' | 'forkedFrom'>> & { note?: string; by?: By } = {}): Experiment {
  check(tokens, 'Those tokens have problems, so no experiment was created.')
  const clean = named(name)
  const id = newId(clean)
  const at = now()
  const meta: Experiment = {
    id, name: clean, createdAt: at, updatedAt: at,
    siteId: options.siteId ?? null,
    forkedFrom: options.forkedFrom ?? null,
    versions: [{ n: 1, at, note: options.note ?? 'Starting point', by: options.by ?? 'you' }],
  }
  const text = serialize(tokens)
  write(inLibrary('experiments', id, 'versions', '1.json'), text)
  write(inLibrary('experiments', id, 'tokens.json'), text)
  saveMeta(meta) // last: a folder without this file isn't an experiment yet
  emit({ kind: 'library' })
  return meta
}

export function forkExperiment(id: string, name: string, version: number | null, by: By = 'you') {
  const from = metaOf(id)
  const tokens = version ? versionTokens(id, version) : draftOf(id)
  return createExperiment(name || `${from.name} copy`, tokens, { siteId: from.siteId, forkedFrom: { id, name: from.name, version }, note: `Forked from ${from.name}${version ? `, version ${version}` : ''}`, by })
}

export function renameExperiment(id: string, name: string) {
  saveMeta({ ...metaOf(id), name: named(name) })
  emit({ kind: 'library' })
}

/** Moved to the library's Deleted folder rather than erased. */
export function deleteExperiment(id: string) {
  const dir = dirOf(id)
  mkdirSync(inLibrary('Deleted'), { recursive: true })
  renameSync(dir, inLibrary('Deleted', `${id}-${Date.now()}`))
  const ui = getUi()
  if (ui.experimentId === id) setUi({ experimentId: listExperiments()[0]?.id ?? null })
  emit({ kind: 'library' })
}

/** Edits this close together to the same tokens are one history entry (a slider drag). */
const COALESCE_MS = 3000

function saveDraft(id: string, next: Tokens, by: By, label: string) {
  check(next)
  const changes = changesBetween(draftOf(id), next) as Change[]
  if (!changes.length) return
  const history = historyOf(id)
  const last = history.at(-1)
  const at = now()
  const paths = (list: Change[]) => list.map((c) => c.path).join()
  if (last && last.by === by && last.label === label && paths(last.changes) === paths(changes) && Date.parse(at) - Date.parse(last.at) < COALESCE_MS) {
    last.at = at
    last.changes = last.changes.map((c, i) => ({ ...c, after: changes[i].after }))
  } else history.push({ id: newId('h'), at, by, label, changes })
  write(path.join(dirOf(id), 'tokens.json'), serialize(next))
  writeJson(path.join(dirOf(id), 'history.json'), history.slice(-200))
  saveMeta({ ...metaOf(id), updatedAt: at })
  emit({ kind: 'draft', experimentId: id, by })
}

/** Replaces whole tokens, leaving everything else in the draft as it is now. */
export function editDraft(id: string, changes: { path: string; type: string; token: unknown }[], by: By, label = 'Edited') {
  saveDraft(id, applyChanges(draftOf(id), changes) as Tokens, by, label)
}
export const replaceDraft = saveDraft

/** Puts back what one history entry changed, even if other edits came later. */
export function undoEntry(id: string, entryId: string) {
  const entry = historyOf(id).find((h) => h.id === entryId)
  if (!entry) throw new Problem('That change is no longer in the history.', [], 404)
  editDraft(id, entry.changes.map((c) => ({ path: c.path, type: c.type, token: c.before })), 'you', `Undid “${entry.label}”`)
}

export function saveVersion(id: string, note: string, by: By = 'you') {
  const meta = metaOf(id)
  const n = meta.versions.at(-1)!.n + 1
  const at = now()
  write(inLibrary('experiments', id, 'versions', `${n}.json`), serialize(draftOf(id)))
  saveMeta({ ...meta, updatedAt: at, versions: [...meta.versions, { n, at, note: String(note ?? '').trim().slice(0, 200), by }] })
  emit({ kind: 'library' })
  return n
}

/** The version a push should name: the newest one, saving the draft first if it has moved on. */
export function versionForPush(id: string, note: string) {
  const { tokens, latest, versions } = openExperiment(id)
  return changesBetween(latest, tokens).length ? saveVersion(id, note) : versions.at(-1)!.n
}

export const restoreVersion = (id: string, n: number) => saveDraft(id, versionTokens(id, n), 'you', `Restored version ${n}`)

/* ─────────────── Sites, pushes, what's on screen ─────────────── */

export const listSites = () => readJson<Site[]>(inLibrary('sites.json'), [])
export function siteById(id: string) {
  const site = listSites().find((s) => s.id === id)
  if (!site) throw new Problem('That site isn’t registered.', [], 404)
  return site
}
export function putSite(site: Site) {
  const others = listSites().filter((s) => s.id !== site.id)
  writeJson(inLibrary('sites.json'), [...others, site].sort((a, b) => a.name.localeCompare(b.name)))
  emit({ kind: 'library' })
}
export function removeSite(id: string) {
  writeJson(inLibrary('sites.json'), listSites().filter((s) => s.id !== id))
  if (getUi().siteId === id) setUi({ siteId: null })
  emit({ kind: 'library' })
}

export const listPushes = () => readJson<PushRecord[]>(inLibrary('pushes.json'), [])
export function addPush(record: PushRecord) {
  writeJson(inLibrary('pushes.json'), [...listPushes(), record])
  emit({ kind: 'library' })
}

const DEFAULT_UI: Ui = { experimentId: null, siteId: null, compare: { kind: 'site' }, view: 'draft', size: 'desktop', theme: 'light', tab: 'components', prepared: null }
export const getUi = (): Ui => ({ ...DEFAULT_UI, ...readJson<Partial<Ui>>(path.join(HOME, 'ui.json'), {}) })
export function setUi(patch: Partial<Ui>, by: By = 'you') {
  writeJson(path.join(HOME, 'ui.json'), { ...getUi(), ...patch })
  emit({ kind: 'ui', by })
}

/** The design system's own tokens: what a brand new experiment begins with. */
export const starterTokens = () => readJson<Tokens>(path.join(/* turbopackIgnore: true */ process.cwd(), '../tokens/tokens.json'), {})

/** A first experiment, so the app never opens empty. */
function seed() {
  if (!existsSync(inLibrary('experiments'))) createExperiment('Dabbleon Styles', starterTokens(), { note: 'From the design system' })
}

export function snapshot(): Snapshot {
  seed()
  const experiments = listExperiments()
  const sites = listSites()
  const ui = getUi()
  if (!experiments.some((e) => e.id === ui.experimentId)) ui.experimentId = experiments[0]?.id ?? null
  if (!sites.some((s) => s.id === ui.siteId)) ui.siteId = sites[0]?.id ?? null
  if (ui.compare.kind === 'experiment' && !experiments.some((e) => e.id === (ui.compare as { id: string }).id)) ui.compare = { kind: 'site' }
  return { experiments, sites, ui, pushes: listPushes(), library: libraryDir() }
}
