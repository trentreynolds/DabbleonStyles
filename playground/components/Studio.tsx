'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { applyChanges, changedPaths, changesBetween } from '../../scripts/lib/elements.mjs'
import { APPLE, SIZES_KEY, aliasOf, flatten, getToken, modeKey, rawValue, validate, withValue, withoutOverride, worldsOf } from '../../scripts/lib/tokens.mjs'
import { alteredElements, whatIs, type Altered } from '../lib/changes'
import { perform, type Window as StudioWindow } from '../lib/claude'
import { Refused, api } from '../lib/client'
import { appleName } from '../lib/groups'
import { tokenName } from '../lib/names'
import type { State } from '../lib/page/cascade'
import { editField, editKey, type Scope } from '../lib/page/edit'
import { PageView, type Field, type Inspection } from '../lib/page/view'
import type { By, Change, Experiment, FlatToken, Mode, Size, Snapshot, Token, Tokens, TokenValue, Touch, Ui } from '../lib/types'
import { useEvents } from '../lib/useEvents'
import { useExperiment } from '../lib/useExperiment'
import { useSite } from '../lib/useSite'
import { Changes } from './Changes'
import { Controls } from './Controls'
import { ErrorNote } from './Dialog'
import { LibraryDialog, SiteHistoryDialog, SitesDialog, VersionsDialog } from './Library'
import { Menu } from './Menu'
import { PageFrame } from './PageFrame'
import { PushDialog } from './PushDialog'
import { Segmented } from './Segmented'
import { TakeDialog } from './TakeDialog'
import { Toolbar } from './Toolbar'
import styles from './studio.module.css'

const SIZES: { value: Size; label: string }[] = [{ value: 'desktop', label: 'Desktop' }, { value: 'tablet', label: 'Tablet' }, { value: 'phone', label: 'Phone' }]
const SAMPLES = [{ path: 'sample:page', title: 'Sample page' }, { path: 'sample:components', title: 'Buttons, cards and forms' }, { path: 'sample:type', title: 'Text styles' }]
type Panel = 'library' | 'versions' | 'sites' | 'history' | 'push' | 'take' | null

export function Studio({ initial }: { initial: Snapshot }) {
  const [data, setData] = useState(initial)
  const { ui, sites, experiments } = data
  const site = sites.find((s) => s.id === ui.siteId) ?? null
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState('')
  const [panel, setPanel] = useState<Panel>(null)
  const [fromClaude, setFromClaude] = useState(false)
  const [allStyles, setAllStyles] = useState(false)
  const [original, setOriginal] = useState(false)
  const [viewing, setViewing] = useState<{ n: number; tokens: Tokens } | null>(null)
  const [world, setWorld] = useState<string | null>(null)

  const [built, setBuilt] = useState<{ src: string; view: PageView } | null>(null)
  const [doc, setDoc] = useState<Document | null>(null)
  const [problem, setProblem] = useState<{ message: string; detail: string } | null>(null)
  const [round, setRound] = useState(0)
  const [selected, setSelected] = useState<Element | null>(null)
  const [state, setState] = useState<State>('normal')
  const [found, setFound] = useState<Inspection | null>(null)
  const [scope, setScope] = useState<Scope>('only')
  const [sizeOnly, setSizeOnly] = useState(false)
  const [pointedAt, setPointedAt] = useState<Field | null>(null)
  const [covered, setCovered] = useState(0)
  const looking = useRef<Altered | null>(null) // to select once its page has opened

  /* ─────────────── The draft and the site it is for ─────────────── */

  const work = useRef<{ flush: () => Promise<unknown>; load: () => Promise<unknown> }>({ flush: async () => {}, load: async () => {} })
  const { opened, pages, refresh: refreshSite } = useSite(site?.id ?? null, ui.experimentId, () => work.current.flush(), () => work.current.load(), setError)
  const draftId = site ? (opened?.experimentId ?? null) : ui.experimentId
  const { experiment, tokens: draft, touched, commit, undo, redo, canUndo, canRedo, load, flush } = useExperiment(draftId, setError)
  work.current = { flush, load }
  const tokens = viewing?.tokens ?? draft
  const live = opened?.state.tokens ?? (site ? null : experiment?.latest) ?? null
  const readOnly = Boolean(viewing)

  const uiWrites = useRef({ count: 0, last: Promise.resolve() as Promise<unknown> })
  const setUi = useCallback((patch: Partial<Ui>) => {
    setData((d) => ({ ...d, ui: { ...d.ui, ...patch } }))
    uiWrites.current.count++
    uiWrites.current.last = uiWrites.current.last.then(() => api.ui(patch)).catch(setError)
  }, [])
  /** Reads everything again. Something picked here in the meantime wins over what comes back. */
  const refresh = useCallback(async () => {
    const { count, last } = uiWrites.current
    try {
      await last
      const next = await api.snapshot()
      setData((d) => (uiWrites.current.count === count ? next : { ...next, ui: d.ui }))
    } catch (e) { setError(e) }
  }, [])
  // The server settles which draft a site opens with.
  useEffect(() => { if (opened && opened.experimentId !== ui.experimentId) refresh() }, [opened, ui.experimentId, refresh])

  /* ─────────────── The page in the preview ─────────────── */

  const sample = ui.page.startsWith('sample:')
  const src = sample ? `/preview?show=${ui.page.slice(7)}&round=${round}` : site ? `/replica?site=${encodeURIComponent(site.id)}&path=${encodeURIComponent(ui.page)}&round=${round}` : null
  // Only good for the address it was built from: the old page is gone as soon as that changes.
  const view = built && built.src === src ? built.view : null
  const sources = sample ? NO_SOURCES : opened?.sources ?? null
  const mode = useMemo<Mode>(() => ({ theme: ui.theme, world, size: ui.size }), [ui.theme, world, ui.size])
  const elementMode = useMemo<Mode>(() => (view && found ? view.mode(found.el, ui.theme, ui.size) : mode), [view, found, ui.theme, ui.size, mode])

  const select = useCallback((el: Element | null, as: State = 'normal') => {
    // Back to "only this" each time, so the whole site is never changed by accident.
    setSelected(el); setState(as); setScope('only'); setOriginal(false); setPointedAt(null)
    if (!el) setFound(null)
  }, [])
  const leavePage = useCallback(() => { setDoc(null); setBuilt(null); setProblem(null); select(null) }, [select])
  // A new address, or a fresh copy of the same one.
  useLayoutEffect(leavePage, [src, leavePage])
  // The rules are matched once per copy, so a change in how the site is written needs a new copy.
  const read = useRef(sources)
  useEffect(() => {
    if (!sources) return
    if (read.current && read.current !== sources) setRound((r) => r + 1)
    read.current = sources
  }, [sources])

  const onLoad = useCallback((loaded: Document) => {
    const message = loaded.body.dataset.studioProblem
    if (message) setProblem({ message, detail: loaded.body.textContent ?? '' })
    else setDoc(loaded)
  }, [])
  // One view per copy. A second would read the first one's edits as the site's own styles.
  const made = useRef<PageView | null>(null)
  useEffect(() => {
    if (!src || !doc?.defaultView || !sources) return
    if (made.current?.doc !== doc || made.current.sources !== sources) made.current = new PageView(doc, sources)
    setBuilt({ src, view: made.current })
  }, [src, doc, sources])

  // Draws the draft on the page, then reads the selected element back from it.
  useLayoutEffect(() => {
    if (!view || !tokens) return
    view.look(ui.theme, sample ? world : undefined)
    view.draw(original && live ? live : tokens, original)
    view.hover(state === 'hover' ? selected : null)
    if (!original) setFound(selected?.isConnected ? view.inspect(selected, state, ui.theme, ui.size) : null)
  }, [view, tokens, live, original, ui.theme, ui.size, selected, state, sample, world])

  const places = useMemo(() => (view && pointedAt?.everywhere ? view.places(pointedAt.everywhere.path, elementMode) : []), [view, pointedAt, elementMode])

  const altered = useMemo(() => (live && draft ? alteredElements(live, draft, touched, site ? data.pushes.filter((p) => p.siteId === site.id) : []) : []), [live, draft, touched, data.pushes, site])
  const show = useCallback((a: Altered) => {
    if (!view) return
    const el = view.find(a) ?? view.places(a.items[0].path, mode)[0]
    if (!el) return setNotice(`${a.label} isn’t on this page.`)
    select(el, a.items.every((i) => /pointed at/.test(i.what)) ? 'hover' : 'normal')
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
  }, [view, mode, select])
  useEffect(() => { if (view && tokens && looking.current) { const a = looking.current; looking.current = null; show(a) } }, [view, tokens, show])

  /* ─────────────── Changing things ─────────────── */

  const edit = useCallback((field: Field, value: TokenValue, how: { scope: Scope; sizeOnly: boolean; by: By }) => {
    if (!draft || !view || !found || readOnly) throw new Refused('This version can’t be edited.', ['Go back to the draft first.'])
    const next = editField(draft, field, value, { ...how, mode: view.mode(found.el, ui.theme, ui.size) })
    const problems = validate(next.tokens) as string[]
    if (problems.length) throw new Refused('That value can’t be used.', problems)
    const touch: Touch = { ...found.touch, page: ui.page }
    commit(next.tokens, next.key, { by: how.by, label: `${found.name.label}: ${whatIs(field.id).toLowerCase()}`, touched: { [next.path]: touch } })
  }, [draft, view, found, readOnly, ui.theme, ui.size, ui.page, commit])
  const attempt = (work: () => void) => { try { work(); setError(null) } catch (e) { setError(e) } }

  const setTicked = useCallback((paths: string[], on: boolean) => setUi({ ticked: on ? [...new Set([...ui.ticked, ...paths])] : ui.ticked.filter((p) => !paths.includes(p)) }), [setUi, ui.ticked])
  const reset = useCallback((paths: string[], by: By = 'you') => {
    if (!draft || !live) return
    const back = (changesBetween(live, draft) as Change[]).filter((c) => paths.includes(c.path)).map((c) => ({ path: c.path, type: c.type, token: c.before }))
    commit(applyChanges(draft, back) as Tokens, '', { by, label: `Reset ${back.map((c) => tokenName(c.path)).slice(0, 3).join(', ')}` })
  }, [draft, live, commit])

  // The raw list of styles, for changing one without finding it on a page.
  const setToken = useCallback((path: string, value: TokenValue) => {
    if (!draft) return
    const token = getToken(draft, path) as Token
    // The palette is the same in light and dark; everything that uses it can differ.
    const type = path.startsWith('palette.') ? '' : (flatten(draft) as FlatToken[]).find((t) => t.path === path)!.type
    const key = editKey(token, type, mode)
    const overrides = token.$extensions?.[SIZES_KEY] as Record<string, Record<string, unknown>> | undefined
    const size = mode.size && overrides?.[mode.size] && key in overrides[mode.size] ? mode.size : null
    const next = withValue(draft, path, key, value, size) as Tokens
    if (!size && Array.isArray(value) && !aliasOf(value) && token.$extensions?.[APPLE])
      (getToken(next, path) as Token).$extensions![APPLE] = appleName(value as string[])
    commit(next, `${path}|${key}|${size}`, { label: tokenName(path) })
  }, [draft, mode, commit])
  const setTokenSizeOnly = (path: string, on: boolean) => {
    if (!draft || !mode.size) return
    const token = getToken(draft, path) as Token
    const key = modeKey(token, mode)
    commit((on ? withValue(draft, path, key, rawValue(token, mode), mode.size) : withoutOverride(draft, path, key, mode.size)) as Tokens, '', { label: tokenName(path) })
  }
  const changed = useMemo(() => new Set(tokens && live ? (changedPaths(live, tokens) as string[]) : []), [tokens, live])

  const openDraft = useCallback((e: Experiment, version?: number) => {
    setViewing(null); setPanel(null)
    const own = sites.some((s) => s.id === e.siteId)
    setUi({ experimentId: e.id, siteId: own ? e.siteId : null, ...(own ? (sample ? { page: '/' } : {}) : { page: 'sample:page' }), ticked: [] })
    refresh()
    if (version) api.version(e.id, version).then((t) => setViewing({ n: version, tokens: t }), setError)
  }, [setUi, refresh, sites, sample])
  const openSite = (id: string) => { setViewing(null); setUi({ siteId: id, experimentId: null, page: '/', ticked: [] }) }
  const openPanel = (next: Panel) => flush().then(() => (next === 'versions' ? load() : undefined)).then(() => { setFromClaude(false); setPanel(next) }, setError)
  const saveVersion = () => flush().then(() => api.saveVersion(draftId!, '')).then((n) => { setNotice(`Saved as version ${n}`); load() }).catch(setError)

  /* ─────────────── Claude ─────────────── */

  const handle = useRef<StudioWindow>(null!)
  handle.current = {
    ui, site, sites, pages, view, problem: problem?.message ?? null, tokens, mode: elementMode, found, altered,
    go: (patch) => { setViewing(null); setUi(patch.siteId && patch.siteId !== ui.siteId ? { experimentId: null, page: '/', ticked: [], ...patch } : patch) },
    select, edit, reset, undo, save: flush,
    review: (paths) => { setUi({ ticked: paths }); setFromClaude(true); setPanel('push') },
  }
  useEvents({
    onLibrary: () => { refresh(); load() },
    onDraft: (id) => { if (id === draftId) { setNotice('Claude made a change'); load(true) } },
    onUi: refresh,
    onAsk: (action, args) => perform(() => handle.current, action, args),
  })

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 5000)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement && !['range', 'checkbox', 'radio'].includes(e.target.type)
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') { if (typing) (e.target as HTMLElement).blur(); else select(null) }
      if (typing || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || readOnly) return
      e.preventDefault()
      if (e.shiftKey) redo(); else undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo, select, readOnly])

  // How much of the page the toolbar hides, so the page can scroll clear of it.
  const watch = useRef<ResizeObserver | null>(null)
  const toolbar = useCallback((node: HTMLDivElement | null) => {
    watch.current?.disconnect()
    if (!node) return setCovered(0)
    watch.current = new ResizeObserver(() => setCovered(node.offsetHeight))
    watch.current.observe(node)
  }, [])

  const anchor = selected?.closest('a[href]')?.getAttribute('href') ?? null
  const link = useMemo(() => {
    if (!anchor || sample || !site?.url) return null
    try { const url = new URL(anchor, new URL(ui.page, site.url)); const path = url.pathname.replace(/(.)\/$/, '$1'); return url.host.replace(/^www\./, '') === new URL(site.url).host.replace(/^www\./, '') && path !== ui.page ? path : null } catch { return null }
  }, [anchor, sample, site?.url, ui.page])

  const own = experiments.filter((e) => e.siteId === site?.id)
  const others = pages.filter((p) => !p.main)
  return (
    <div className={styles.app}>
      <h1 className={styles.hidden}>Style Studio</h1>
      <header className={styles.bar}>
        <select aria-label="Site" className={styles.pickOne} value={site?.id ?? ''} onChange={(e) => (e.target.value === 'add' ? openPanel('sites') : openSite(e.target.value))}>
          {!site && <option value="">{experiment?.name ?? 'No site yet'}</option>}
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          <option value="add">Add a site…</option>
        </select>
        <select aria-label="Page" className={styles.pickOne} value={ui.page} onChange={(e) => setUi({ page: e.target.value })}>
          {!sample && !pages.some((p) => p.path === ui.page) && <option value={ui.page}>{ui.page === '/' ? 'Home' : ui.page}</option>}
          {pages.filter((p) => p.main).map((p) => <option key={p.path} value={p.path}>{p.title}</option>)}
          {others.length > 0 && <optgroup label="More pages">{others.map((p) => <option key={p.path} value={p.path}>{p.title}</option>)}</optgroup>}
          <optgroup label="Samples">{SAMPLES.map((p) => <option key={p.path} value={p.path}>{p.title}</option>)}</optgroup>
        </select>
        <Segmented label="Screen size" options={SIZES} value={ui.size} onChange={(size) => { setSizeOnly(false); setUi({ size }) }} />
        <button type="button" className={styles.button} aria-pressed={original} disabled={!live || !altered.length || readOnly} onClick={() => setOriginal(!original)}>Show original</button>
        <p className={styles.status} role="status">{notice || (own.length > 1 && experiment ? `Draft: ${experiment.name}` : '')}</p>
        <button type="button" className={styles.button} onClick={undo} disabled={!canUndo || readOnly}>Undo</button>
        <button type="button" className={styles.button} onClick={redo} disabled={!canRedo || readOnly}>Redo</button>
        <Menu label="More" items={[
          { label: 'Edit all styles as a list', checked: allStyles, onSelect: () => setAllStyles(!allStyles) },
          { label: 'Preview in dark', hint: !sample && view?.pinned === 'light' ? 'Visitors always see light' : undefined, checked: ui.theme === 'dark', onSelect: () => setUi({ theme: ui.theme === 'dark' ? 'light' : 'dark' }) },
          { label: 'Copy the page again', hint: 'If the site has changed', disabled: !src, onSelect: () => { refreshSite(); setRound((r) => r + 1) } },
          'line',
          { label: 'Save a version', disabled: !draftId, onSelect: saveVersion },
          { label: 'Versions and history…', disabled: !experiment, onSelect: () => openPanel('versions') },
          { label: 'Take styles from another draft…', disabled: !experiment, onSelect: () => openPanel('take') },
          { label: 'All drafts…', onSelect: () => openPanel('library') },
          'line',
          { label: 'Sites…', onSelect: () => openPanel('sites') },
          { label: 'What has been pushed…', disabled: !site, onSelect: () => openPanel('history') },
        ]} />
      </header>

      <ErrorNote error={error} onDismiss={() => setError(null)} />
      {viewing && (
        <div className={styles.banner} role="status">
          <span>You’re looking at version {viewing.n}. It can’t be edited.</span>
          <button type="button" className={styles.button} onClick={() => setViewing(null)}>Back to the draft</button>
          <button type="button" className={styles.button} onClick={() => api.restore(draftId!, viewing.n).then(() => { setViewing(null); return load(true) }, setError)}>Restore it</button>
        </div>
      )}

      <div className={styles.panes}>
        <main className={styles.work}>
          {src && !problem && <PageFrame src={src} title={sample ? 'Sample' : `${site?.name}, ${ui.page}`} size={ui.size} view={view} selected={selected} places={places} covered={covered} onLoad={onLoad} onSelect={select} />}
          {src && !problem && (!view || !tokens) && <p className={styles.waiting} role="status">{sample ? 'Opening the sample…' : 'Making a copy of the page…'}</p>}
          {problem && (
            <div className={styles.start}>
              <h2>{problem.message}</h2>
              {problem.detail && <p>{problem.detail}</p>}
              <div className={styles.actions}>
                <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => setRound((r) => r + 1)}>Try again</button>
                <button type="button" className={styles.button} onClick={() => openPanel('sites')}>Sites</button>
              </div>
            </div>
          )}
          {!src && (
            <div className={styles.start}>
              <h2>Add your site to begin</h2>
              <p>Style Studio makes a copy of its pages for you to change here. The real site stays as it is until you push.</p>
              <div className={styles.actions}><button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => openPanel('sites')}>Add a site</button></div>
            </div>
          )}
          {found && tokens && (
            <div ref={toolbar} className={styles.toolsPlace}>
              <Toolbar found={found} tokens={tokens} mode={elementMode} size={ui.size} scope={scope} sizeOnly={sizeOnly} readOnly={readOnly || original} link={link}
                onScope={setScope} onSizeOnly={setSizeOnly} onState={setState} onSelect={select} onHighlight={setPointedAt}
                onEdit={(field, value) => attempt(() => edit(field, value, { scope, sizeOnly, by: 'you' }))}
                onToggle={() => { if (view && found.opens) { view.toggle(found.opens); setFound(view.inspect(found.el, state, ui.theme, ui.size)) } }}
                onOpen={(page) => setUi({ page })} onClose={() => select(null)} />
            </div>
          )}
        </main>

        {allStyles && tokens ? (
          <div className={styles.listSide}>
            <header><h2>All styles</h2><button type="button" className={styles.button} onClick={() => setAllStyles(false)}>Back to changes</button></header>
            <Controls tokens={tokens} mode={mode} worlds={worldsOf(tokens) as string[]} changed={changed} readOnly={readOnly} onWorld={setWorld} onChange={setToken} onReset={(p) => reset([p])} onSizeOnly={setTokenSizeOnly} />
          </div>
        ) : (
          <Changes site={site} altered={altered} ticked={new Set(ui.ticked)} selected={found?.touch.key ?? null} busy={readOnly || !live} onTick={setTicked} onReset={reset} onPush={() => openPanel('push')}
            onShow={(a) => { if (a.page && a.page !== ui.page) { looking.current = a; setUi({ page: a.page }) } else show(a) }} />
        )}
      </div>

      {panel === 'library' && <LibraryDialog data={data} onOpen={(e) => openDraft(e)} onClose={() => setPanel(null)} />}
      {panel === 'versions' && experiment && <VersionsDialog experiment={experiment} onView={(n) => api.version(experiment.id, n).then((t) => setViewing({ n, tokens: t }), setError)} onChanged={() => load(true)} onOpen={openDraft} onClose={() => setPanel(null)} />}
      {panel === 'sites' && <SitesDialog sites={sites} onClose={() => { setPanel(null); refresh(); setRound((r) => r + 1) }} />}
      {panel === 'history' && site && <SiteHistoryDialog data={data} site={site} onOpen={openDraft} onClose={() => setPanel(null)} />}
      {panel === 'take' && experiment && draft && <TakeDialog experiment={experiment} tokens={draft} experiments={experiments} onApply={(next) => commit(next, '', { label: 'Took styles from another draft' })} onClose={() => setPanel(null)} />}
      {panel === 'push' && site && experiment && (
        <PushDialog site={site} experimentId={experiment.id} altered={altered.filter((a) => !a.waiting)} ticked={ui.ticked} fromClaude={fromClaude}
          onPushed={(paths) => { setTicked(paths, false); refresh() }} onClose={() => { setPanel(null); refreshSite(); load() }} />
      )}
    </div>
  )
}

const NO_SOURCES: [] = []
