'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Refused } from '../lib/client'
import styles from './studio.module.css'

export function Dialog({ title, intro, wide, footer, onClose, children }: { title: string; intro?: ReactNode; wide?: boolean; footer?: ReactNode; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className={`${styles.dialog} ${wide ? styles.wide : ''}`} onClose={onClose} aria-labelledby={id}>
      <header>
        <div>
          <h2 id={id}>{title}</h2>
          {intro && <p>{intro}</p>}
        </div>
        <button type="button" className={styles.button} onClick={() => ref.current?.close()}>Close</button>
      </header>
      <div className={styles.dialogBody}>{children}</div>
      {footer && <footer>{footer}</footer>}
    </dialog>
  )
}

export function ErrorNote({ error, onDismiss }: { error: unknown; onDismiss?: () => void }) {
  if (!error) return null
  const details = (error as Refused).details ?? []
  return (
    <div className={styles.error} role="alert">
      <div>
        <strong>{(error as Error).message}</strong>
        {details.length > 0 && <ul>{details.slice(0, 8).map((d, i) => <li key={i}>{d}</li>)}</ul>}
      </div>
      {onDismiss && <button type="button" className={styles.button} onClick={onDismiss}>Dismiss</button>}
    </div>
  )
}

/** Asks for a second click instead of a browser confirm box, which a Mac web view may not show. */
export function ConfirmButton({ children, confirm, onConfirm, disabled }: { children: string; confirm: string; onConfirm: () => void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false)
  return (
    <button type="button" className={`${styles.button} ${armed ? styles.dangerous : ''}`} disabled={disabled} onBlur={() => setArmed(false)} onClick={() => { if (armed) { setArmed(false); onConfirm() } else setArmed(true) }}>
      {armed ? confirm : children}
    </button>
  )
}

export const when = (at: string) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
