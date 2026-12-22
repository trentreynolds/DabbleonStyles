'use client'

import { useEffect, useRef, useState } from 'react'
import styles from './studio.module.css'

export type MenuItem = { label: string; hint?: string; onSelect: () => void; disabled?: boolean; checked?: boolean } | 'line'

/** Everything that isn't needed while changing something. */
export function Menu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    root.current!.querySelector<HTMLElement>('[role^="menuitem"]:not(:disabled)')?.focus()
    const outside = (e: Event) => { if (!root.current!.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('pointerdown', outside, true)
    return () => window.removeEventListener('pointerdown', outside, true)
  }, [open])
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); return button.current!.focus() }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const all = [...root.current!.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)')]
    const i = all.indexOf(document.activeElement as HTMLElement)
    all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus()
  }
  return (
    <div className={styles.menu} ref={root} onKeyDown={open ? onKey : undefined}>
      <button ref={button} type="button" className={styles.button} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3" cy="8" r="1.4" /><circle cx="8" cy="8" r="1.4" /><circle cx="13" cy="8" r="1.4" /></svg>
      </button>
      {open && (
        <div role="menu" aria-label={label}>
          {items.map((item, i) => item === 'line' ? <hr key={i} /> : (
            <button key={item.label} type="button" role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={item.checked} disabled={item.disabled} onClick={() => { setOpen(false); item.onSelect() }}>
              <span>{item.checked && '✓ '}{item.label}</span>{item.hint && <small>{item.hint}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
