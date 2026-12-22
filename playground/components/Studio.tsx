'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { changedPaths, elementOf, fingerprint } from '../../scripts/lib/elements.mjs'
import { APPLE, SIZES_KEY, aliasOf, allModes, flatten, getToken, modeKey, rawValue, toCss, withValue, withoutOverride, worldsOf } from '../../scripts/lib/tokens.mjs'
import { api } from '../lib/client'
import { appleName } from '../lib/groups'
import type { Experiment, FlatToken, Mode, SiteState, Snapshot, Size, StudioEvent, Tab, Theme, Token, Tokens, TokenValue, Ui } from '../lib/types'
import { useExperiment } from '../lib/useExperiment'
import { Controls } from './Controls'
import { ErrorNote } from './Dialog'
import { LibraryDialog, SiteHistoryDialog, SitesDialog, VersionsDialog } from './Library'
import { MixDialog, PushDialog } from './PushDialog'
import { Segmented } from './Segmented'
import { Stage, type Side } from './Stage'
import styles from './studio.module.css'

const TABS: { value: Tab; label: string }[] = [{ value: 'components', label: 'Components' }, { value: 'type', label: 'Type' }, { value: 'page', label: 'Page' }]
const SIZES: { value: Size | 'all'; label: string }[] = [{ value: 'phone', label: 'Phone' }, { value: 'tablet', label: 'Tablet' }, { value: 'desktop', label: 'Desktop' }, { value: 'all', label: 'All sizes' }]
const VIEWS: { value: Ui['view']; label: string }[] = [{ value: 'draft', label: 'Draft' }, { value: 'split', label: 'Split' }, { value: 'flip', label: 'Flip' }]
const THEMES: { value: Theme; label: string }[] = [{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]
type Panel = 'library' | 'versions' | 'sites' | 'history' | 'push' | 'mix' | null

export function Studio({ initial }: { initial: Snapshot }) {
  const [data, setData] = useState(initial)
  const [error, setError] = useState<unknown>(null)
  const [panel, setPanel] = useState<Panel>(initial.ui.prepared ? 'push' : null)
  const [world, setWorld] = useState<string | null>(null)
  const [viewing, setViewing] = useState<{ n: number; tokens: Tokens } | null>(null)
  const [flipped, setFlipped] = useState(false)
  const [outline, setOutline] = useState(false)
  const [real, setReal] = useState(false)
  const [notice, setNotice] = useState('')
  const { ui, sites, experiments } = data
  const site = sites.find((s) => s.id === ui.siteId) ?? null

  const { experiment, tokens: draft, commit, undo, canUndo, load, flush } = useExperiment(ui.experimentId, setError)
  const tokens = viewing?.tokens ?? draft

  const setUi = useCallback((patch: Partial<Ui>) => {
    setData((d) => ({ ...d, ui: { ...d.ui, ...patch } }))
    api.ui(patch).catch(setError)
  }, [])
  const refresh = useCallback(() => api.snapshot().then(setData, setError), [])

  const openExperiment = useCallback((e: Experiment, version?: number) => {
    setViewing(null)
    setPanel(null)
    // Straight to its own site, if it came from one.
    setUi({ experimentId: e.id, ...(e.siteId && sites.some((s) => s.id === e.siteId) ? { siteId: e.siteId } : {}) })
    refresh()
    if (version) api.version(e.id, version).then((t) => setViewing({ n: version, tokens: t }), setError)
  }, [setUi, refresh, sites])

  // Changes made elsewhere, mostly by Claude.
  const openId = useRef(ui.experimentId)
  useEffect(() => { openId.current = ui.experimentId }, [ui.experimentId])
  useEffect(() => {
    const events = new EventSource('/api/events')
    let lost = false
    events.onerror = () => { lost = true }
    events.onopen = () => { if (lost) { lost = false; refresh(); load(true) } }
    events.onmessage = ({ data: text }) => {
      const event = JSON.parse(text) as StudioEvent
      if (event.kind === 'draft') { if (event.by === 'claude' && event.experimentId === openId.current) { setNotice('Claude made a change'); load(true) } }
      else if (event.kind === 'library') { refresh(); load() }
      else if (event.by === 'claude') api.snapshot().then((next) => { setData(next); if (next.ui.prepared) setPanel('push') }, setError)
    }
    return () => events.close()
  }, [refresh, load])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  // What the draft is compared with.
  const [baseline, setBaseline] = useState<{ key: string; tokens: Tokens; site?: SiteState } | null>(null)
  const [baselineError, setBaselineError] = useState<unknown>(null)
  const [round, setRound] = useState(0)
  const compare = ui.view !== 'draft'
  const compareKey = !compare ? '' : ui.compare.kind === 'experiment' ? `experiment:${ui.compare.id}` : site ? `site:${site.id}` : ''
  useEffect(() => {
    let current = true
    setBaseline(null); setBaselineError(null)
    const [kind, id] = compareKey.split(':')
    if (!id) return
    const loading = kind === 'site' ? api.site(id).then((s) => ({ key: compareKey, tokens: s.tokens, site: s })) : api.open(id).then((e) => ({ key: compareKey, tokens: e.tokens }))
    loading.then((b) => current && setBaseline(b), (e) => current && setBaselineError(e))
    return () => { current = false }
  }, [compareKey, round])

  const against = compare && baseline ? baseline.tokens : experiment?.latest
  const changed = useMemo(() => new Set(tokens && against ? (changedPaths(against, tokens) as string[]) : []), [tokens, against])
  const unsaved = useMemo(() => (draft && experiment ? changedPaths(experiment.latest, draft).length : 0), [draft, experiment])
  const outlined = useMemo(() => {
    if (!outline || !tokens || !against) return []
    // Only what differs in what is on screen; with all sizes up, at any of them.
    const modes = (allModes({ $extensions: {} }) as Mode[]).filter((m) => m.theme === ui.theme && m.size && (ui.size === 'all' || m.size === ui.size)).map((m) => ({ ...m, world }))
    return [...new Set((flatten(tokens) as FlatToken[]).filter((t) => !getToken(against, t.path) || fingerprint(tokens, t.path, modes) !== fingerprint(against, t.path, modes)).map((t) => elementOf(t.path) as string))]
  }, [outline, tokens, against, ui.theme, ui.size, world])

  const css = useMemo(() => (tokens ? (toCss(tokens) as string) : ''), [tokens])
  const baseCss = useMemo(() => (baseline ? (toCss(baseline.tokens) as string) : ''), [baseline])
  const sides = useMemo<Side[]>(() => {
    const look = { kind: 'style-studio' as const, tab: ui.tab, theme: ui.theme, world }
    const mine: Side = { key: 'draft', label: viewing ? `Version ${viewing.n}` : 'Draft', note: experiment?.name, state: { ...look, css, outline: outlined } }
    if (!compare || !baseline) return [mine]
    const isSite = baseline.key.startsWith('site:')
    const other: Side = isSite && real && site?.url
      ? { key: 'real', label: `${site.name}, the real page`, url: site.url, state: null }
      : { key: 'other', label: isSite ? 'Live' : 'Compared with', note: isSite ? `${site?.name}, ${baseline.site!.commit.slice(0, 7)}` : experiments.find((e) => `experiment:${e.id}` === baseline.key)?.name, state: { ...look, css: baseCss, outline: [] } }
    return ui.view === 'split' ? [other, mine] : [flipped ? other : mine]
  }, [ui.tab, ui.theme, ui.view, world, viewing, experiment, css, baseCss, outlined, compare, baseline, real, site, experiments, flipped])

  const mode: Mode = { theme: ui.theme, world, size: ui.size === 'all' ? null : ui.size }

  const setValue = useCallback((path: string, value: TokenValue) => {
    if (!draft) return
    const token = getToken(draft, path) as Token
    // Color roles always have their own dark value; everything else has one
    // value unless the file already gives it more.
    const key = modeKey(token, mode) as string
    const overrides = token.$extensions?.[SIZES_KEY] as Record<string, Record<string, unknown>> | undefined
    const size = mode.size && overrides?.[mode.size] && key in overrides[mode.size] ? mode.size : null
    const next = withValue(draft, path, key, value, size) as Tokens
    if (!size && Array.isArray(value) && !aliasOf(value) && token.$extensions?.[APPLE])
      (getToken(next, path) as Token).$extensions![APPLE] = appleName(value as string[])
    commit(next, `${path}|${key}|${size}`)
  }, [draft, mode.theme, mode.world, mode.size, commit]) // eslint-disable-line react-hooks/exhaustive-deps

  const sizeOnly = (path: string, on: boolean) => {
    if (!draft || !mode.size) return
    const token = getToken(draft, path) as Token
    const key = modeKey(token, mode)
    commit((on ? withValue(draft, path, key, rawValue(token, mode), mode.size) : withoutOverride(draft, path, key, mode.size)) as Tokens)
  }

  const resetToken = (path: string) => {
    if (!draft || !against) return
    const next = structuredClone(draft)
    const token = getToken(next, path) as unknown as Record<string, unknown>
    const was = getToken(against, path)
    if (!was) return setError(new Error(`${path} doesn’t exist there, so there is nothing to reset it to.`))
    for (const k of Object.keys(token)) if (k !== '$type') delete token[k]
    Object.assign(token, structuredClone(was))
    commit(next)
  }

  const saveVersion = async () => {
    if (!experiment) return
    try {
      await flush()
      const n = await api.saveVersion(experiment.id, '')
      setNotice(`Saved version ${n}`)
      load()
    } catch (e) { setError(e) }
  }
  const show = async (next: Panel) => {
    try { await flush(); if (next === 'versions') await load() } catch (e) { return setError(e) }
    setPanel(next)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement && !['range', 'color', 'checkbox', 'radio'].includes(e.target.type)
      if (typing || document.querySelector('dialog[open]')) return
      if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !e.shiftKey) { e.preventDefault(); if (!viewing) undo() }
      if (e.key === 'f' && !e.metaKey && !e.ctrlKey && !(e.target instanceof HTMLSelectElement) && ui.view === 'flip') setFlipped((f) => !f)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, viewing, ui.view])

  return (
    <div className={styles.app}>
      <header className={styles.bar}>
        <h1 className={styles.title}>Style Studio</h1>
        <select aria-label="Experiment" className={styles.pickOne} value={ui.experimentId ?? ''} onChange={(e) => openExperiment(experiments.find((x) => x.id === e.target.value)!)}>
          {experiments.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        <button type="button" className={styles.button} onClick={() => show('library')}>Library</button>
        <button type="button" className={styles.button} onClick={() => show('versions')} disabled={!experiment}>Versions</button>
        <button type="button" className={styles.button} onClick={() => show('mix')} disabled={!experiment}>Take from…</button>
        <p className={styles.status} role="status">{notice || (experiment && (unsaved ? `${unsaved} changed since version ${experiment.versions.at(-1)!.n}` : `Same as version ${experiment.versions.at(-1)!.n}`))}</p>
        <button type="button" className={styles.button} onClick={() => { setNotice(''); undo() }} disabled={!canUndo || Boolean(viewing)}>Undo</button>
        <button type="button" className={styles.button} onClick={saveVersion} disabled={!unsaved}>Save version</button>
        <span className={styles.divider} />
        <select aria-label="Site" className={styles.pickOne} value={ui.siteId ?? ''} onChange={(e) => setUi({ siteId: e.target.value })} disabled={!sites.length}>
          {!sites.length && <option value="">No sites yet</option>}
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button type="button" className={styles.button} onClick={() => show('sites')}>Sites</button>
        <button type="button" className={styles.button} onClick={() => show('history')} disabled={!site}>History</button>
        <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => show('push')} disabled={!site || !experiment || Boolean(viewing)}>Push…</button>
      </header>

      <ErrorNote error={error} onDismiss={() => setError(null)} />
      {viewing && (
        <div className={styles.banner} role="status">
          <span>You’re looking at version {viewing.n}. It can’t be edited.</span>
          <button type="button" className={styles.button} onClick={() => setViewing(null)}>Back to the draft</button>
          <button type="button" className={styles.button} onClick={() => api.restore(ui.experimentId!, viewing.n).then(() => { setViewing(null); return load(true) }, setError)}>Restore it</button>
        </div>
      )}

      <div className={styles.panes}>
        {tokens ? <Controls tokens={tokens} mode={mode} worlds={worldsOf(tokens) as string[]} changed={changed} readOnly={Boolean(viewing)} onWorld={setWorld} onChange={setValue} onReset={resetToken} onSizeOnly={sizeOnly} /> : <aside className={styles.controls}><p className={styles.empty}>Opening…</p></aside>}
        <section className={styles.preview} aria-label="Preview">
          <div className={styles.toolbar}>
            <Segmented label="Preview" options={TABS} value={ui.tab} onChange={(tab) => setUi({ tab })} />
            <Segmented label="Theme" options={THEMES} value={ui.theme} onChange={(theme) => setUi({ theme })} />
            <Segmented label="Size" options={SIZES} value={ui.size} onChange={(size) => setUi({ size })} />
            <span className={styles.spacer} />
            <Segmented label="View" options={VIEWS} value={ui.view} onChange={(view) => { setFlipped(false); setUi({ view }) }} />
          </div>
          {compare && (
            <div className={styles.toolbar}>
              <label className={styles.inline}>Compare with
                <select className={styles.pickOne} value={ui.compare.kind === 'site' ? 'site' : ui.compare.id} onChange={(e) => setUi({ compare: e.target.value === 'site' ? { kind: 'site' } : { kind: 'experiment', id: e.target.value } })}>
                  <option value="site">{site ? `${site.name}, live` : 'A site (none added yet)'}</option>
                  {experiments.filter((e) => e.id !== ui.experimentId).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </label>
              <button type="button" className={styles.button} onClick={() => setRound((r) => r + 1)}>Refresh</button>
              {ui.view === 'flip' && <button type="button" className={styles.button} onClick={() => setFlipped((f) => !f)} disabled={!baseline}>Show {flipped ? 'draft' : ui.compare.kind === 'site' ? 'live' : 'the other'} (F)</button>}
              <span className={styles.spacer} />
              <label className={styles.inline}><input type="checkbox" checked={outline} onChange={(e) => setOutline(e.target.checked)} /> Outline changed parts</label>
              {ui.compare.kind === 'site' && site?.url && <label className={styles.inline}><input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} /> Load the real page</label>}
              {!baseline && !baselineError && compareKey && <span className={styles.note} role="status">Reading…</span>}
            </div>
          )}
          <ErrorNote error={baselineError} />
          {tokens && <Stage sides={sides} size={ui.size} />}
        </section>
      </div>

      {panel === 'library' && <LibraryDialog data={data} onOpen={(e) => openExperiment(e)} onClose={() => setPanel(null)} />}
      {panel === 'versions' && experiment && <VersionsDialog experiment={experiment} onView={(n) => api.version(experiment.id, n).then((t) => setViewing({ n, tokens: t }), setError)} onChanged={() => load(true)} onOpen={openExperiment} onClose={() => setPanel(null)} />}
      {panel === 'sites' && <SitesDialog sites={sites} onClose={() => { setPanel(null); refresh() }} />}
      {panel === 'history' && site && <SiteHistoryDialog data={data} site={site} onOpen={openExperiment} onClose={() => setPanel(null)} />}
      {panel === 'push' && site && experiment && draft && (
        <PushDialog key={JSON.stringify(ui.prepared)} experiment={experiment} tokens={draft} sites={sites} siteId={site.id} prepared={ui.prepared} theme={ui.theme}
          onClose={() => { setPanel(null); if (ui.prepared) setUi({ prepared: null }); refresh(); load(); setRound((r) => r + 1) }} />
      )}
      {panel === 'mix' && experiment && draft && <MixDialog experiment={experiment} tokens={draft} experiments={experiments} theme={ui.theme} onApply={(next) => commit(next)} onClose={() => setPanel(null)} />}
    </div>
  )
}
