'use client'

import type { Altered, Item } from '../lib/changes'
import type { Site } from '../lib/types'
import styles from './studio.module.css'

type Props = {
  site: Site | null
  altered: Altered[]
  ticked: Set<string>
  selected: string | null
  busy: boolean
  onTick: (paths: string[], on: boolean) => void
  onShow: (element: Altered) => void
  onReset: (paths: string[]) => void
  onPush: () => void
}

/** What has been altered, what to send, and the button that sends it. */
export function Changes({ site, altered, ticked, selected, busy, onTick, onShow, onReset, onPush }: Props) {
  const open = altered.filter((a) => !a.waiting)
  const waiting = altered.filter((a) => a.waiting)
  const paths = open.flatMap((a) => a.items.map((i) => i.path))
  const chosen = paths.filter((p) => ticked.has(p)).length
  const elements = open.filter((a) => a.items.some((i) => ticked.has(i.path))).length
  return (
    <aside className={styles.changes} aria-label="Changes">
      <header>
        <h2>Changes</h2>
        {site && open.length > 1 && <Tick checked={chosen === paths.length} some={chosen > 0} onChange={(on) => onTick(paths, on)}>Select all</Tick>}
      </header>
      <div className={styles.changeList}>
        {altered.length === 0 && (
          <div className={styles.start}>
            <p>Click anything on the page to change how it looks.</p>
            <p>Each thing you change is listed here.{site && ' When you’re happy with it, tick it and push it to the site.'}</p>
          </div>
        )}
        <ul>
          {open.map((a) => {
            const own = a.items.map((i) => i.path)
            const on = own.filter((p) => ticked.has(p)).length
            return (
              <li key={a.key} data-selected={a.key === selected || undefined} data-plain={!site || undefined}>
                <div className={styles.changeHead}>
                  {site && <Tick checked={on === own.length} some={on > 0} onChange={(v) => onTick(own, v)} label={`Push ${a.label}`} />}
                  <button type="button" className={styles.changeName} onClick={() => onShow(a)} title="Show it on the page">{a.label}</button>
                </div>
                <ul>{a.items.map((i) => <Line key={i.path} item={i} onReset={busy ? undefined : () => onReset([i.path])} />)}</ul>
              </li>
            )
          })}
        </ul>
        {waiting.length > 0 && (
          <>
            <h3>Pushed, waiting to be merged</h3>
            <ul>
              {waiting.map((a) => (
                <li key={a.key} data-waiting>
                  <div className={styles.changeHead}><button type="button" className={styles.changeName} onClick={() => onShow(a)}>{a.label}</button>{a.waiting!.prUrl && <a href={a.waiting!.prUrl} target="_blank" rel="noreferrer">Pull request</a>}</div>
                  <ul>{a.items.map((i) => <Line key={i.path} item={i} />)}</ul>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {site && (
        <footer>
          <p>{elements ? `${elements} of ${open.length} selected` : open.length ? 'Tick what you want to push' : 'Nothing to push yet'}</p>
          <button type="button" className={`${styles.button} ${styles.primary} ${styles.push}`} disabled={!chosen || busy} onClick={onPush}>Push to site</button>
        </footer>
      )}
    </aside>
  )
}

export function Line({ item: i, note, onReset }: { item: Item; note?: string; onReset?: () => void }) {
  return (
    <li className={styles.line}>
      <span>
        {i.what}{i.when && `, ${i.when}`}{i.shared && <em> everywhere it’s used</em>}
        <span className={styles.values}><Shown {...i.before} /> <span aria-label="changed to">→</span> <Shown {...i.after} /></span>
        {i.also.map((r) => <span key={r.when} className={styles.values}><Shown {...r.before} /> <span aria-label="changed to">→</span> <Shown {...r.after} /> {r.when}</span>)}
        {note && <span className={styles.warn}>{note}</span>}
      </span>
      {onReset && <button type="button" className={styles.linkish} onClick={onReset} aria-label={`Undo the change to ${i.what}`}>Reset</button>}
    </li>
  )
}
function Shown({ text, color }: { text: string; color: string | null }) {
  return <span className={styles.shown}>{color && <span className={styles.chip} style={{ background: color }} />}{text}</span>
}

export function Tick({ checked, some, onChange, label, children }: { checked: boolean; some?: boolean; onChange: (on: boolean) => void; label?: string; children?: string }) {
  return <label className={styles.tick}><input type="checkbox" aria-label={label} checked={checked} ref={(el) => { if (el) el.indeterminate = Boolean(some) && !checked }} onChange={(e) => onChange(e.target.checked)} />{children}</label>
}
