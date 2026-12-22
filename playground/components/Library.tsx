'use client'

import { useEffect, useMemo, useState } from 'react'
import { ELEMENTS, elementOf } from '../../scripts/lib/elements.mjs'
import { api } from '../lib/client'
import { tokenName } from '../lib/names'
import type { Experiment, OpenExperiment, PushRecord, Site, SiteState, Snapshot } from '../lib/types'
import { ConfirmButton, Dialog, ErrorNote, when } from './Dialog'
import { DeployStatus } from './PushDialog'
import styles from './studio.module.css'

/** Runs something, keeping its error and whether it is still going. */
function useAction() {
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const act = async (work: () => Promise<unknown>) => {
    setBusy(true); setError(null)
    try { await work() } catch (e) { setError(e) } finally { setBusy(false) }
  }
  return { error, busy, act }
}

export function LibraryDialog({ data, onOpen, onClose }: { data: Snapshot; onOpen: (e: Experiment) => void; onClose: () => void }) {
  const { error, busy, act } = useAction()
  const [name, setName] = useState('')
  const [from, setFrom] = useState(data.sites[0] ? `site:${data.ui.siteId ?? data.sites[0].id}` : 'design-system')
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const [dir, setDir] = useState(data.library)
  const create = () => act(async () => {
    const [kind, id] = from.split(':')
    const site = data.sites.find((s) => s.id === id)
    onOpen(kind === 'site' ? await api.importSite(id, name || `${site?.name} draft`) : await api.create(name || 'New draft'))
  })
  return (
    <Dialog title="All drafts" intro="Try different directions side by side. No site changes until you push." onClose={onClose}>
      <ErrorNote error={error} />
      <form className={styles.newRow} onSubmit={(e) => { e.preventDefault(); create() }}>
        <label className={styles.formRow}>New draft
          <input className={styles.search} placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={styles.formRow}>Start from
          <select className={styles.select} value={from} onChange={(e) => setFrom(e.target.value)}>
            {data.sites.map((s) => <option key={s.id} value={`site:${s.id}`}>{s.name}, as it is now</option>)}
            <option value="design-system">Dabbleon Styles</option>
          </select>
        </label>
        <button className={`${styles.button} ${styles.primary}`} disabled={busy}>{busy ? 'Working…' : 'Create'}</button>
      </form>
      <ul className={styles.rows}>
        {data.experiments.map((e) => (
          <li key={e.id}>
            {renaming?.id === e.id ? (
              <form className={styles.rename} onSubmit={(ev) => { ev.preventDefault(); act(() => api.rename(e.id, renaming.name)).then(() => setRenaming(null)) }}>
                <input autoFocus aria-label="Name" className={styles.search} value={renaming.name} onChange={(ev) => setRenaming({ ...renaming, name: ev.target.value })} />
                <button className={styles.button}>Save</button>
              </form>
            ) : (
              <div className={styles.rowMain}>
                <strong>{e.name}</strong>
                <span className={styles.note}>
                  {e.versions.length} {e.versions.length === 1 ? 'version' : 'versions'}, edited {when(e.updatedAt)}
                  {e.siteId && data.sites.some((s) => s.id === e.siteId) && `, from ${data.sites.find((s) => s.id === e.siteId)!.name}`}
                  {e.forkedFrom && `, forked from ${e.forkedFrom.name}`}
                </span>
              </div>
            )}
            <button type="button" className={styles.button} onClick={() => onOpen(e)}>Open</button>
            <button type="button" className={styles.button} onClick={() => act(() => api.fork(e.id, `${e.name} copy`))}>Duplicate</button>
            <button type="button" className={styles.button} onClick={() => setRenaming({ id: e.id, name: e.name })}>Rename</button>
            <ConfirmButton confirm="Really delete?" disabled={data.experiments.length < 2} onConfirm={() => act(() => api.remove(e.id))}>Delete</ConfirmButton>
          </li>
        ))}
      </ul>
      <form className={styles.newRow} onSubmit={(e) => { e.preventDefault(); act(() => api.setLibrary(dir)) }}>
        <label className={styles.formRow}>Library folder
          <input className={styles.search} value={dir} onChange={(e) => setDir(e.target.value)} />
        </label>
        <button className={styles.button} disabled={busy || dir === data.library}>Use this folder</button>
      </form>
      <p className={styles.empty}>Changing the folder opens the library that is there, or starts one. It doesn’t move your drafts. Deleted ones go to its Deleted folder.</p>
    </Dialog>
  )
}

export function VersionsDialog({ experiment, onView, onChanged, onOpen, onClose }: { experiment: OpenExperiment; onView: (n: number) => void; onChanged: () => void; onOpen: (e: Experiment) => void; onClose: () => void }) {
  const { error, act } = useAction()
  return (
    <Dialog title={`${experiment.name}: versions and history`} onClose={onClose}>
      <ErrorNote error={error} />
      <h3 className={styles.listTitle}>Saved versions</h3>
      <ul className={styles.rows}>
        {[...experiment.versions].reverse().map((v) => (
          <li key={v.n}>
            <div className={styles.rowMain}><strong>Version {v.n}</strong><span className={styles.note}>{when(v.at)}{v.by === 'claude' && ', by Claude'}{v.note && `. ${v.note}`}</span></div>
            <button type="button" className={styles.button} onClick={() => { onView(v.n); onClose() }}>Preview</button>
            <button type="button" className={styles.button} onClick={() => act(async () => { await api.restore(experiment.id, v.n); onChanged() })}>Restore</button>
            <button type="button" className={styles.button} onClick={() => act(async () => onOpen(await api.fork(experiment.id, `${experiment.name} v${v.n}`, v.n)))}>Fork</button>
          </li>
        ))}
      </ul>
      <h3 className={styles.listTitle}>Changes</h3>
      {experiment.history.length === 0 && <p className={styles.empty}>No changes yet.</p>}
      <ul className={styles.rows}>
        {[...experiment.history].reverse().slice(0, 60).map((h) => (
          <li key={h.id}>
            <div className={styles.rowMain}>
              <span>{h.by === 'claude' && <span className={styles.sizeBadge}>Claude</span>} {h.label}</span>
              <span className={styles.note}>{when(h.at)}. {h.changes.slice(0, 3).map((c) => tokenName(c.path)).join(', ')}{h.changes.length > 3 && ` and ${h.changes.length - 3} more`}</span>
            </div>
            <button type="button" className={styles.button} onClick={() => act(async () => { await api.undoEntry(experiment.id, h.id); onChanged() })}>Undo this</button>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}

const BLANK: Site = { id: '', name: '', repo: '', branch: 'main', tokensPath: 'styles/tokens.json', build: '', url: '', push: 'pr' }

export function SitesDialog({ sites, onClose }: { sites: Site[]; onClose: () => void }) {
  const { error, busy, act } = useAction()
  const [site, setSite] = useState<Site>(sites[0] ?? BLANK)
  const [saved, setSaved] = useState(false)
  const field = (key: 'name' | 'repo' | 'branch' | 'tokensPath' | 'url' | 'build', label: string, hint?: string) => (
    <label className={styles.formRow}>{label}
      <input className={styles.search} value={site[key]} onChange={(e) => { setSaved(false); setSite({ ...site, [key]: e.target.value }) }} />
      {hint && <span className={styles.note}>{hint}</span>}
    </label>
  )
  return (
    <Dialog title="Sites" intro="Each site keeps its own tokens file in its own repo." onClose={onClose}>
      <ErrorNote error={error} />
      <div className={styles.siteTabs}>
        {sites.map((s) => <button key={s.id} type="button" className={styles.button} aria-pressed={s.id === site.id} onClick={() => { setSite(s); setSaved(false) }}>{s.name}</button>)}
        <button type="button" className={styles.button} aria-pressed={!site.id} onClick={() => { setSite(BLANK); setSaved(false) }}>Add a site</button>
      </div>
      <form className={styles.form} onSubmit={(e) => { e.preventDefault(); act(async () => { setSite(await api.saveSite(site)); setSaved(true) }) }}>
        {field('name', 'Name')}
        {field('repo', 'Repo', 'The folder of your local clone. A Git address also works; the app then keeps its own copy.')}
        {field('branch', 'Branch')}
        {field('tokensPath', 'Tokens file', 'Path inside the repo.')}
        {field('url', 'Live address', 'Where the pages you see here are copied from.')}
        {field('build', 'Build command', 'Optional. Only for repos that commit generated files. Runs on this Mac before each push.')}
        <label className={styles.formRow}>When I push
          <select className={styles.select} value={site.push} onChange={(e) => { setSaved(false); setSite({ ...site, push: e.target.value as Site['push'] }) }}>
            <option value="pr">Open a pull request</option>
            <option value="main">Push straight to {site.branch || 'main'}, which goes live</option>
          </select>
        </label>
        <div className={styles.actions}>
          {site.id && <ConfirmButton confirm="Really remove?" onConfirm={() => act(async () => { await api.removeSite(site.id); setSite(BLANK) })}>Remove from the app</ConfirmButton>}
          <span className={styles.footNote} role="status">{saved && 'Saved'}</span>
          <button className={`${styles.button} ${styles.primary}`} disabled={busy}>{busy ? 'Checking…' : 'Save site'}</button>
        </div>
      </form>
    </Dialog>
  )
}

/** Where each piece of a site came from, and what each experiment has given to every site. */
export function SiteHistoryDialog({ data, site, onOpen, onClose }: { data: Snapshot; site: Site; onOpen: (e: Experiment, version: number) => void; onClose: () => void }) {
  const [state, setState] = useState<SiteState | null>(null)
  const [error, setError] = useState<unknown>(null)
  useEffect(() => { api.site(site.id).then(setState, setError) }, [site.id])
  const experiment = (id: string) => data.experiments.find((e) => e.id === id)
  const source = (id: string, name: string, version: number) => {
    const e = experiment(id)
    return e ? <button type="button" className={styles.reset} onClick={() => onOpen(e, version)}>{e.name}, version {version}</button> : <>{name}, version {version} <span className={styles.note}>(not in this library)</span></>
  }
  const pieces = useMemo(() => {
    const found = new Map<string, { element: string; id: string; name: string; version: number; at: string; count: number }>()
    for (const [path, o] of Object.entries(state?.meta.tokens ?? {})) {
      const element = elementOf(path) as string
      const key = `${element}|${o.experimentId}|${o.version}`
      const was = found.get(key)
      found.set(key, { element, id: o.experimentId, name: o.experiment, version: o.version, at: o.at, count: (was?.count ?? 0) + 1 })
    }
    return [...found.values()]
  }, [state])
  const pending = data.pushes.filter((p) => p.siteId === site.id && !state?.meta.pushes.some((m) => m.id === p.id)).reverse()
  const byExperiment = Object.entries(Object.groupBy(data.pushes, (p: PushRecord) => p.experimentId)) as [string, PushRecord[]][]
  return (
    <Dialog title={`${site.name}: what has been pushed`} onClose={onClose}>
      <ErrorNote error={error} />
      {!state && !error && <p className={styles.empty} role="status">Reading the site’s repo…</p>}
      {pending.length > 0 && (
        <>
          <h3 className={styles.listTitle}>Pushed, not on {site.branch} yet</h3>
          <ul className={styles.rows}>{pending.map((p) => (
            <li key={p.id}><div className={styles.rowMain}><strong>{p.elements.join(', ')}</strong><span className={styles.note}>{when(p.at)}, from {p.experiment}, version {p.version}</span></div><DeployStatus id={p.id} />{p.prUrl && <a href={p.prUrl} target="_blank" rel="noreferrer">Pull request</a>}</li>
          ))}</ul>
        </>
      )}
      {state && (
        <>
          <h3 className={styles.listTitle}>On the site now</h3>
          {pieces.length === 0 && <p className={styles.empty}>Nothing on {site.branch} has come from Style Studio yet.</p>}
          <ul className={styles.rows}>{ELEMENTS.flatMap((e) => pieces.filter((p) => p.element === e.id).map((p) => (
            <li key={`${e.id}${p.id}${p.version}`}><div className={styles.rowMain}><strong>{e.name}</strong><span className={styles.note}>{p.count} {p.count === 1 ? 'style' : 'styles'}, {when(p.at)}</span></div><span>{source(p.id, p.name, p.version)}</span></li>
          )))}</ul>
          {state.meta.pushes.length > 0 && <>
            <h3 className={styles.listTitle}>Timeline</h3>
            <ul className={styles.rows}>{[...state.meta.pushes].reverse().map((p) => (
              <li key={p.id}><div className={styles.rowMain}><strong>{p.elements.join(', ')}</strong><span className={styles.note}>{when(p.at)}{data.pushes.find((r) => r.id === p.id) && `, commit ${data.pushes.find((r) => r.id === p.id)!.commit.slice(0, 7)}`}</span></div><span>{source(p.experimentId, p.experiment, p.version)}</span></li>
            ))}</ul>
          </>}
        </>
      )}
      {byExperiment.length > 0 && (
        <>
          <h3 className={styles.listTitle}>What each draft has given, across all sites</h3>
          <ul className={styles.rows}>{byExperiment.map(([id, list]) => (
            <li key={id}><div className={styles.rowMain}><strong>{experiment(id)?.name ?? list[0].experiment}</strong><span className={styles.note}>{list.map((p) => `${p.elements.join(', ')} to ${p.site}`).join('; ')}</span></div></li>
          ))}</ul>
        </>
      )}
    </Dialog>
  )
}
