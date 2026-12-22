'use client'

import { useEffect, useMemo, useState } from 'react'
import { changedPaths, conflicts as findConflicts, merge } from '../../scripts/lib/elements.mjs'
import { api } from '../lib/client'
import type { Choice, Conflict, Experiment, OpenExperiment, Tokens } from '../lib/types'
import { Dialog, ErrorNote } from './Dialog'
import { ConflictList, ElementPicker } from './Merge'
import styles from './studio.module.css'

/** Takes chosen styles from another draft into the open one. */
export function TakeDialog({ experiment, tokens, experiments, onApply, onClose }: { experiment: OpenExperiment; tokens: Tokens; experiments: Experiment[]; onApply: (next: Tokens) => void; onClose: () => void }) {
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
  const undecided = conflicts.filter((c) => !c.missing && !choices[c.path]).length
  return (
    <Dialog title="Take styles from another draft" intro={`They go into ${experiment.name}, where you can see them on the page before pushing.`} onClose={onClose}
      footer={<>
        <span className={styles.footNote}>{undecided > 0 && `${undecided} ${undecided === 1 ? 'question' : 'questions'} to answer first`}</span>
        <button type="button" className={`${styles.button} ${styles.primary}`} disabled={!paths.length || undecided > 0} onClick={() => { onApply(merge(tokens, source, paths, choices) as Tokens); onClose() }}>Take these</button>
      </>}>
      <div className={styles.review}>
        <ErrorNote error={error} />
        {others.length === 0 ? <p>There is no other draft yet. You can make one in All drafts.</p> : (
          <label className={styles.formRow}>From
            <select className={styles.select} value={from} onChange={(e) => setFrom(e.target.value)}>{others.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
          </label>
        )}
        {source && (differing.length ? <ElementPicker paths={differing} selected={selected} onChange={setSelected} /> : <p>These two drafts are the same.</p>)}
        {conflicts.length > 0 && <><h3>Differences these rely on</h3><ConflictList conflicts={conflicts} choices={choices} onChoose={(p, c) => setChoices((o) => ({ ...o, [p]: c }))} target={experiment.name} source={name} /></>}
      </div>
    </Dialog>
  )
}
