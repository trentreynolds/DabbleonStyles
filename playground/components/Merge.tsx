'use client'

import { ELEMENTS, elementOf } from '../../scripts/lib/elements.mjs'
import type { Choice, Conflict, FileDiff, TokenValue } from '../lib/types'
import { show } from '../lib/diff'
import { tokenName } from '../lib/names'
import styles from './studio.module.css'

const SIGN = { add: '+', remove: '−', same: ' ', gap: '⋯' }

/** Everything that differs, by element, with a checkbox per element and per token. */
export function ElementPicker({ paths, selected, onChange }: { paths: string[]; selected: Set<string>; onChange: (next: Set<string>) => void }) {
  const set = (list: string[], on: boolean) => {
    const next = new Set(selected)
    for (const p of list) if (on) next.add(p); else next.delete(p)
    onChange(next)
  }
  const groups = ELEMENTS.map((e) => ({ ...e, paths: paths.filter((p) => elementOf(p) === e.id) })).filter((g) => g.paths.length)
  return (
    <ul className={styles.elements}>
      {groups.map((g) => {
        const count = g.paths.filter((p) => selected.has(p)).length
        return (
          <li key={g.id}>
            <label className={styles.pick}>
              <input type="checkbox" checked={count === g.paths.length} ref={(el) => { if (el) el.indeterminate = count > 0 && count < g.paths.length }} onChange={(e) => set(g.paths, e.target.checked)} />
              <strong>{g.name}</strong>
              <span className={styles.note}>{count && count < g.paths.length ? `${count} of ${g.paths.length}` : `${g.paths.length} changed`}</span>
            </label>
            <details>
              <summary className={styles.note}>Choose one by one</summary>
              {g.paths.map((p) => (
                <label key={p} className={styles.pick}>
                  <input type="checkbox" checked={selected.has(p)} onChange={(e) => set([p], e.target.checked)} />
                  <span>{tokenName(p)}</span>
                </label>
              ))}
            </details>
          </li>
        )
      })}
    </ul>
  )
}

export function ConflictList({ conflicts, choices, onChoose, target, source }: { conflicts: Conflict[]; choices: Record<string, Choice>; onChoose: (path: string, choice: Choice) => void; target: string; source: string }) {
  return (
    <ul className={styles.conflicts}>
      {conflicts.map((c) => (
        <li key={c.path}>
          <p><strong>{tokenName(c.path)}</strong> <span className={styles.note}>used by {c.usedBy.length === 1 ? tokenName(c.usedBy[0]) : `${c.usedBy.length} of these`}{c.mode.theme === 'dark' && ', in dark'}{c.mode.size && `, on ${c.mode.size}`}</span></p>
          {c.missing ? <p className={styles.note}>{target} doesn’t have this one, so it comes along: <Value type={c.type} value={c.mine} /></p> : (
            <fieldset>
              <label><input type="radio" name={`c-${c.path}`} checked={choices[c.path] === 'keep'} onChange={() => onChoose(c.path, 'keep')} /> Use {target}’s value <Value type={c.type} value={c.theirs!} /></label>
              <label><input type="radio" name={`c-${c.path}`} checked={choices[c.path] === 'bring'} onChange={() => onChoose(c.path, 'bring')} /> Bring {source}’s value <Value type={c.type} value={c.mine} /></label>
              {choices[c.path] === 'bring' && (
                <p className={styles.warn}>
                  This changes {tokenName(c.path)} everywhere on {target}{c.affects.length > 0 && <>, along with {c.affects.length} other {c.affects.length === 1 ? 'style' : 'styles'}: {c.affects.slice(0, 6).map(tokenName).join(', ')}{c.affects.length > 6 && ' and more'}</>}.
                </p>
              )}
            </fieldset>
          )}
        </li>
      ))}
    </ul>
  )
}

function Value({ type, value }: { type: string; value: TokenValue }) {
  return <span className={styles.value}>{type === 'color' && <span className={styles.chip} style={{ background: String(value) }} />}{show(value)}</span>
}

export function DiffView({ diff }: { diff: FileDiff }) {
  return (
    <>
      <p className={styles.diffTitle}><span className={styles.tokenName}>{diff.path}</span> <span className={styles.note}>{diff.added} added, {diff.removed} removed</span></p>
      <pre className={styles.diff}>{diff.lines.map((line, n) => <span key={n} className={styles[line.kind]}>{SIGN[line.kind]} {line.text}{'\n'}</span>)}</pre>
    </>
  )
}
