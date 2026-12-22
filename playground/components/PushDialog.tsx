'use client'

import { useEffect, useMemo, useState } from 'react'
import { changedPaths, conflicts as findConflicts, merge } from '../../scripts/lib/elements.mjs'
import { toCss } from '../../scripts/lib/tokens.mjs'
import { api } from '../lib/client'
import type { Choice, Conflict, Deploy, Experiment, OpenExperiment, PushPlan, PushRecord, Site, SiteState, Size, Tab, Theme, Tokens, Ui } from '../lib/types'
import { Dialog, ErrorNote } from './Dialog'
import { ConflictList, DiffView, ElementPicker } from './Merge'
import { Segmented } from './Segmented'
import { Stage } from './Stage'
import styles from './studio.module.css'

const SIZE_OPTIONS: { value: Size; label: string }[] = [{ value: 'phone', label: 'Phone' }, { value: 'tablet', label: 'Tablet' }, { value: 'desktop', label: 'Desktop' }]
const TAB_OPTIONS: { value: Tab | 'diff'; label: string }[] = [{ value: 'components', label: 'Components' }, { value: 'type', label: 'Type' }, { value: 'page', label: 'Page' }]

const stateFor = (tokens: Tokens, tab: Tab, theme: Theme) => ({ kind: 'style-studio' as const, css: toCss(tokens) as string, tab, theme, world: null, outline: [] })

/** The site or experiment as it is, beside how it would be. */
function BeforeAfter({ before, after, name, theme, extra }: { before: Tokens; after: Tokens; name: string; theme: Theme; extra?: { label: string; node: React.ReactNode } }) {
  const [size, setSize] = useState<Size>('tablet')
  const [tab, setTab] = useState<Tab | 'diff'>('components')
  const sides = useMemo(() => tab === 'diff' ? [] : [
    { key: 'before', label: `${name} now`, state: stateFor(before, tab, theme) },
    { key: 'after', label: `${name} after`, state: stateFor(after, tab, theme) },
  ], [before, after, name, tab, theme])
  return (
    <section className={styles.beforeAfter}>
      <div className={styles.toolbar}>
        <Segmented label="Show" options={extra ? [...TAB_OPTIONS, { value: 'diff', label: extra.label }] : TAB_OPTIONS} value={tab} onChange={setTab} />
        <span className={styles.spacer} />
        {tab !== 'diff' && <Segmented label="Size" options={SIZE_OPTIONS} value={size} onChange={setSize} />}
      </div>
      {tab === 'diff' ? <div className={styles.scroll}>{extra!.node}</div> : <Stage sides={sides} size={size} />}
    </section>
  )
}

export function PushDialog({ experiment, tokens, sites, siteId, prepared, theme, onClose }: {
  experiment: OpenExperiment; tokens: Tokens; sites: Site[]; siteId: string; prepared: Ui['prepared']; theme: Theme; onClose: () => void
}) {
  const [target, setTarget] = useState(prepared?.siteId ?? siteId)
  const [state, setState] = useState<SiteState | null>(null)
  const [whole, setWhole] = useState(prepared?.whole ?? false)
  const [selected, setSelected] = useState(new Set(prepared?.paths ?? []))
  const [choices, setChoices] = useState<Record<string, Choice>>(prepared?.choices ?? {})
  const [plan, setPlan] = useState<PushPlan | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [record, setRecord] = useState<PushRecord | null>(null)
  const site = sites.find((s) => s.id === target)!

  const [round, setRound] = useState(0)
  useEffect(() => {
    let current = true
    setState(null); setPlan(null); setError(null)
    api.site(target).then((s) => current && setState(s), (e) => current && setError(e))
    return () => { current = false }
  }, [target, round])

  const request = useMemo(() => ({ experimentId: experiment.id, siteId: target, whole, paths: [...selected], choices }), [experiment.id, target, whole, selected, choices])
  const nothing = !whole && selected.size === 0
  useEffect(() => {
    setPlan(null)
    if (!state || nothing) return
    let current = true
    const timer = setTimeout(() => api.plan(request).then((p) => { if (current) { setPlan(p); setError(null) } }, (e) => current && setError(e)), 200)
    return () => { current = false; clearTimeout(timer) }
  }, [state, request, nothing])

  const differing = useMemo(() => (state ? (changedPaths(state.tokens, tokens) as string[]) : []), [state, tokens])
  const undecided = plan?.conflicts.filter((c) => !c.missing && !choices[c.path]).length ?? 0
  const ready = plan?.diff && !plan.problems.length && !undecided

  const push = async () => {
    if (!plan) return
    setBusy(true); setError(null)
    try { setRecord(await api.push(request, plan.commit)) }
    catch (e) { setError(e); setRound((r) => r + 1) }
    finally { setBusy(false) }
  }

  if (record) return <Pushed record={record} onClose={onClose} />
  return (
    <Dialog wide title={`Push ${experiment.name}`} onClose={onClose}
      intro={prepared ? 'Claude filled this in. Nothing is pushed until you click Push.' : 'Only what you tick is changed on the site.'}
      footer={<>
        <span className={styles.footNote}>{undecided ? `${undecided} ${undecided === 1 ? 'difference needs' : 'differences need'} a choice` : site.push === 'main' ? `Goes straight to ${site.branch}, so it will go live.` : 'Opens a pull request. The live site doesn’t change until you merge it.'}</span>
        <button type="button" className={`${styles.button} ${styles.primary}`} disabled={!ready || busy} onClick={push}>{busy ? 'Pushing…' : `Push to ${site.name}`}</button>
      </>}>
      <div className={styles.split}>
        <div className={styles.side}>
          <ErrorNote error={error} />
          <label className={styles.formRow}>Site
            <select className={styles.select} value={target} onChange={(e) => { setTarget(e.target.value); setChoices({}); setSelected(new Set()) }}>
              {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          {!state && !error && <p className={styles.empty} role="status">Reading {site.name}’s current styles…</p>}
          {state && (differing.length === 0 ? <p className={styles.empty}>{site.name} already matches this experiment.</p> : (
            <>
              <Segmented label="How much" options={[{ value: 0, label: 'Choose parts' }, { value: 1, label: 'Everything' }]} value={whole ? 1 : 0} onChange={(v) => setWhole(v === 1)} />
              {whole
                ? <p className={styles.warn}>Replaces all of {site.name}’s tokens with this experiment’s: {differing.length} differ{plan && plan.removed.length > 0 && `, and ${plan.removed.length} that only the site has are removed (${plan.removed.slice(0, 5).join(', ')})`}.</p>
                : <ElementPicker paths={differing} selected={selected} onChange={setSelected} />}
              {plan && plan.conflicts.length > 0 && (
                <>
                  <h3>Differences these rely on</h3>
                  <ConflictList conflicts={plan.conflicts} choices={choices} onChoose={(p, c) => setChoices((o) => ({ ...o, [p]: c }))} target={site.name} source={experiment.name} />
                </>
              )}
              {plan && plan.problems.length > 0 && <ErrorNote error={{ message: 'The result has problems.', details: plan.problems }} />}
            </>
          ))}
        </div>
        {state && <BeforeAfter before={state.tokens} after={plan?.tokens ?? state.tokens} name={site.name} theme={theme}
          extra={{ label: 'Diff', node: plan?.diff ? <DiffView diff={plan.diff} /> : <p className={styles.empty}>Tick something to see what would change.</p> }} />}
      </div>
    </Dialog>
  )
}

const DEPLOY: Record<Deploy['state'], string> = { pushed: 'Pushed', deploying: 'Deploying', live: 'Live', preview: 'Preview ready', failed: 'Build failed', unknown: 'No status' }
const SETTLED = new Set(['live', 'preview', 'failed', 'unknown'])

/** Checks every ten seconds until Vercel settles, or gives up after fifteen minutes. */
export function DeployStatus({ id }: { id: string }) {
  const [deploy, setDeploy] = useState<Deploy | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let current = true
    const until = Date.now() + 15 * 60_000
    const check = async () => {
      try {
        const next = await api.deploy(id)
        if (!current) return
        setDeploy(next); setError(null)
        if (SETTLED.has(next.state)) return
      } catch (e) { if (current) setError((e as Error).message) }
      if (current && Date.now() < until) timer = setTimeout(check, 10_000)
    }
    check()
    return () => { current = false; clearTimeout(timer) }
  }, [id])
  return (
    <span role="status">
      {error ?? (deploy ? <strong className={deploy.state === 'failed' ? styles.remove : undefined}>{DEPLOY[deploy.state]}</strong> : 'Checking…')}
      {deploy?.detail && <span className={styles.note}> {deploy.detail}</span>}
      {deploy?.url && <> <a href={deploy.url} target="_blank" rel="noreferrer">Open</a></>}
      {deploy?.log && deploy.state === 'failed' && <> <a href={deploy.log} target="_blank" rel="noreferrer">Build log</a></>}
    </span>
  )
}

function Pushed({ record, onClose }: { record: PushRecord; onClose: () => void }) {
  return (
    <Dialog title={`Pushed to ${record.site}`} onClose={onClose}>
      <dl className={styles.facts}>
        <dt>What</dt><dd>{record.elements.join(', ')} from {record.experiment}, version {record.version}</dd>
        <dt>Commit</dt><dd className={styles.tokenName}>{record.commit.slice(0, 7)} on {record.branch}</dd>
        {record.prUrl && <><dt>Pull request</dt><dd><a href={record.prUrl} target="_blank" rel="noreferrer">{record.prUrl}</a></dd></>}
        {record.prError && <><dt>Pull request</dt><dd className={styles.remove}>The branch was pushed, but the pull request couldn’t be opened. {record.prError}</dd></>}
        <dt>Deploy</dt><dd><DeployStatus id={record.id} /></dd>
      </dl>
    </Dialog>
  )
}

/** Takes elements from another experiment into this one. */
export function MixDialog({ experiment, tokens, experiments, theme, onApply, onClose }: { experiment: OpenExperiment; tokens: Tokens; experiments: Experiment[]; theme: Theme; onApply: (next: Tokens) => void; onClose: () => void }) {
  const others = experiments.filter((e) => e.id !== experiment.id)
  const [from, setFrom] = useState(others[0]?.id ?? '')
  const [source, setSource] = useState<Tokens | null>(null)
  const [selected, setSelected] = useState(new Set<string>())
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [error, setError] = useState<unknown>(null)
  const name = others.find((e) => e.id === from)?.name ?? ''
  useEffect(() => {
    let current = true
    setSource(null); setSelected(new Set()); setChoices({})
    if (from) api.open(from).then((e) => current && setSource(e.tokens), (e) => current && setError(e))
    return () => { current = false }
  }, [from])
  const differing = useMemo(() => (source ? (changedPaths(tokens, source) as string[]) : []), [tokens, source])
  const paths = useMemo(() => [...selected], [selected])
  const conflicts = useMemo(() => (source ? (findConflicts(tokens, source, paths) as Conflict[]) : []), [tokens, source, paths])
  const result = useMemo(() => (source ? (merge(tokens, source, paths, choices) as Tokens) : tokens), [tokens, source, paths, choices])
  const undecided = conflicts.filter((c) => !c.missing && !choices[c.path]).length
  return (
    <Dialog wide title={`Take something into ${experiment.name}`} intro="Pick another experiment and the elements you want from it." onClose={onClose}
      footer={<>
        <span className={styles.footNote}>{undecided > 0 && `${undecided} ${undecided === 1 ? 'difference needs' : 'differences need'} a choice`}</span>
        <button type="button" className={`${styles.button} ${styles.primary}`} disabled={!paths.length || undecided > 0} onClick={() => { onApply(result); onClose() }}>Take into {experiment.name}</button>
      </>}>
      <div className={styles.split}>
        <div className={styles.side}>
          <ErrorNote error={error} />
          {others.length === 0 ? <p className={styles.empty}>There is no other experiment yet. Create or duplicate one in the library first.</p> : (
            <label className={styles.formRow}>From
              <select className={styles.select} value={from} onChange={(e) => setFrom(e.target.value)}>{others.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
            </label>
          )}
          {source && (differing.length ? <ElementPicker paths={differing} selected={selected} onChange={setSelected} /> : <p className={styles.empty}>These two experiments are the same.</p>)}
          {conflicts.length > 0 && <><h3>Differences these rely on</h3><ConflictList conflicts={conflicts} choices={choices} onChoose={(p, c) => setChoices((o) => ({ ...o, [p]: c }))} target={experiment.name} source={name} /></>}
        </div>
        <BeforeAfter before={tokens} after={result} name={experiment.name} theme={theme} />
      </div>
    </Dialog>
  )
}
