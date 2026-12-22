'use client'

import { useMemo, useState } from 'react'
import { flatten } from '../../scripts/lib/tokens.mjs'
import { GROUPS } from '../lib/groups'
import { human, tokenName } from '../lib/names'
import type { FlatToken, Mode, Tokens, TokenValue } from '../lib/types'
import { TokenRow } from './TokenRow'
import styles from './studio.module.css'

type Props = {
  tokens: Tokens
  mode: Mode
  worlds: string[]
  changed: Set<string>
  readOnly: boolean
  onWorld: (world: string | null) => void
  onChange: (path: string, value: TokenValue) => void
  onReset: (path: string) => void
  onSizeOnly: (path: string, on: boolean) => void
}

/** "palette.neutral.500" → "palette.neutral"; "space.5" → "space" */
const subgroupOf = (path: string) => path.split('.').slice(0, -1).join('.')
const matches = (path: string, query: string) => path.toLowerCase().includes(query) || tokenName(path).toLowerCase().includes(query)

export function Controls({ tokens, mode, worlds, changed, readOnly, onWorld, onChange, onReset, onSizeOnly }: Props) {
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState<Set<string>>(new Set([GROUPS[0].title]))
  const all = useMemo(() => flatten(tokens) as FlatToken[], [tokens])
  const query = filter.trim().toLowerCase()

  return (
    <aside className={styles.controls} aria-label="All styles">
      <div className={styles.modes}>
        {worlds.length > 0 && (
          <select aria-label="World" className={styles.select} value={mode.world ?? ''} onChange={(e) => onWorld(e.target.value || null)}>
            <option value="">Main colors</option>
            {worlds.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        )}
        <input type="search" className={styles.search} placeholder="Find a style" aria-label="Find a style" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>

      <fieldset className={styles.groups} disabled={readOnly}>
        {GROUPS.map((group) => {
          const list = all.filter((t) => group.prefixes.includes(t.path.split('.')[0]) && (!query || matches(t.path, query)))
          if (!list.length) return null
          const edits = list.filter((t) => changed.has(t.path)).length
          const isOpen = query !== '' || open.has(group.title)
          const toggle = () => setOpen((o) => {
            const next = new Set(o)
            if (!next.delete(group.title)) next.add(group.title)
            return next
          })
          return (
            <section key={group.title} className={styles.group}>
              <h2>
                <button type="button" aria-expanded={isOpen} onClick={toggle}>
                  {group.title}
                  <span className={styles.note}>{edits ? `${edits} changed` : list.length}</span>
                </button>
              </h2>
              {isOpen && list.map((t, i) => {
                const sub = subgroupOf(t.path)
                const showSub = i === 0 ? sub.includes('.') || group.prefixes.length > 1 : sub !== subgroupOf(list[i - 1].path)
                return (
                  <div key={t.path}>
                    {showSub && <h3 className={styles.subhead}>{human(sub.split('.').slice(-1)[0])}</h3>}
                    <TokenRow item={t} all={all} tokens={tokens} mode={mode} changed={changed.has(t.path)} onChange={onChange} onReset={onReset} onSizeOnly={onSizeOnly} />
                  </div>
                )
              })}
            </section>
          )
        })}
        {query && !all.some((t) => matches(t.path, query)) && <p className={styles.empty}>No style matches “{filter}”.</p>}
      </fieldset>
    </aside>
  )
}
