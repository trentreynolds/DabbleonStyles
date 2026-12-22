'use client'

import { useEffect, useMemo, useState } from 'react'
import type { Altered } from '../lib/changes'
import { api } from '../lib/client'
import type { Choice, Deploy, PushPlan, PushRecord, Site } from '../lib/types'
import { Line } from './Changes'
import { Dialog, ErrorNote } from './Dialog'
import { ConflictList, DiffView } from './Merge'
import styles from './studio.module.css'

/** A last look at what was ticked, in plain words, before it is sent. */
export function PushDialog({ site, experimentId, altered, ticked, fromClaude, onPushed, onClose }: { site: Site; experimentId: string; altered: Altered[]; ticked: string[]; fromClaude: boolean; onPushed: (paths: string[]) => void; onClose: () => void }) {
  // Fixed when the window opens, so the list doesn't empty itself once pushed.
  const [chosen] = useState(() => altered.map((a) => ({ ...a, items: a.items.filter((i) => ticked.includes(i.path)) })).filter((a) => a.items.length))
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [plan, setPlan] = useState<PushPlan | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [record, setRecord] = useState<PushRecord | null>(null)
  const [round, setRound] = useState(0)
  const request = useMemo(() => ({ experimentId, siteId: site.id, paths: chosen.flatMap((a) => a.items.map((i) => i.path)), choices }), [experimentId, site.id, chosen, choices])

  useEffect(() => {
    let current = true
    api.plan(request).then((p) => current && setPlan(p), (e) => { if (current) { setPlan(null); setError(e) } })
    return () => { current = false }
  }, [request, round])

  const open = plan?.conflicts.filter((c) => !c.missing) ?? []
  const undecided = open.filter((c) => !choices[c.path]).length
  const push = async () => {
    if (!plan) return
    setBusy(true); setError(null)
    try { setRecord(await api.push(request, plan.commit)); onPushed(request.paths) }
    catch (e) { setError(e); setRound((r) => r + 1) }
    finally { setBusy(false) }
  }

  if (record) return <Pushed record={record} joined={Boolean(plan?.joins)} onClose={onClose} />
  return (
    <Dialog title={`Push to ${site.name}`} onClose={onClose}
      intro={`${fromClaude ? 'Claude picked these. ' : ''}${site.push === 'main' ? 'This goes live as soon as the site has rebuilt.' : plan?.joins ? 'This is added to the pull request you already have open. Your live site changes when you merge it.' : 'This opens a pull request, which is a proposed change on GitHub. Your live site changes when you merge it.'}`}
      footer={<>
        <span className={styles.footNote} role="status">{undecided ? `${undecided} ${undecided === 1 ? 'question' : 'questions'} to answer first` : !plan && !error ? 'Checking the site…' : ''}</span>
        <button type="button" className={styles.button} onClick={onClose}>Cancel</button>
        <button type="button" className={`${styles.button} ${styles.primary}`} disabled={!plan?.diffs.length || Boolean(plan.problems.length) || undecided > 0 || busy} onClick={push}>{busy ? 'Pushing…' : 'Push'}</button>
      </>}>
      <ErrorNote error={error} />
      <div className={styles.review}>
        <ul className={styles.reviewList}>{chosen.map((a) => <li key={a.key}><strong>{a.label}</strong><ul>{a.items.map((i) => <Line key={i.path} item={plan?.moved[i.path] ?? i} note={plan?.moved[i.path] && `${site.name} changed this while you were working. Pushing replaces it with yours.`} />)}</ul></li>)}</ul>
        {open.length > 0 && (
          <>
            <h3>These lean on styles that are different on the site</h3>
            <ConflictList conflicts={open} choices={choices} onChoose={(p, c) => setChoices((o) => ({ ...o, [p]: c }))} target={site.name} source="your draft" />
          </>
        )}
        {plan && plan.problems.length > 0 && <ErrorNote error={{ message: 'The result has problems.', details: plan.problems }} />}
        {plan && !plan.diffs.length && <p>{site.name} already has these.</p>}
        {plan && plan.diffs.length > 0 && (
          <details>
            <summary>See the code that changes, in {plan.diffs.length} {plan.diffs.length === 1 ? 'file' : 'files'}</summary>
            {plan.diffs.map((d) => <DiffView key={d.path} diff={d} />)}
          </details>
        )}
      </div>
    </Dialog>
  )
}

const DEPLOY: Record<Deploy['state'], string> = { pushed: 'Pushed', deploying: 'Building', live: 'Live', preview: 'Preview ready', failed: 'Build failed', unknown: 'No status' }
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

function Pushed({ record, joined, onClose }: { record: PushRecord; joined: boolean; onClose: () => void }) {
  return (
    <Dialog title={record.mode === 'main' ? `Pushed to ${record.site}` : 'Ready to merge'} onClose={onClose}
      intro={record.prUrl ? `${joined ? 'Added to your open pull request.' : 'The pull request is open.'} Merge it on GitHub to put this on ${record.site}.` : undefined}>
      <dl className={styles.facts}>
        <dt>Changed</dt><dd>{record.elements.join(', ')}</dd>
        {record.prUrl && <><dt>Pull request</dt><dd><a href={record.prUrl} target="_blank" rel="noreferrer">{record.prUrl}</a></dd></>}
        {record.prError && <><dt>Pull request</dt><dd className={styles.remove}>Your changes were pushed, but GitHub’s pull request couldn’t be {joined ? 'updated' : 'opened'}. {record.prError}</dd></>}
        <dt>{record.mode === 'main' ? 'Site' : 'Test copy'}</dt><dd><DeployStatus id={record.id} /></dd>
        <dt>Saved as</dt><dd>Version {record.version} of {record.experiment}</dd>
      </dl>
    </Dialog>
  )
}
