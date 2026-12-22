'use client'

import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { flatten, resolve } from '../../scripts/lib/tokens.mjs'
import type { FlatToken, Mode, Tokens } from '../lib/types'
import { ColorPicker } from './ColorPicker'
import styles from './studio.module.css'

type Props = {
  /** What it colors, such as "Text". */
  label: string
  value: string
  /** The site style the color comes from. */
  token: string | null
  /** The style a change is written to. */
  path?: string
  tokens: Tokens
  mode: Mode
  disabled?: boolean
  /** Said in the picker, such as how readable the color is. */
  note?: ReactNode
  /** A color number, or a site style in curly braces. */
  onEdit: (value: string) => void
}

/** A swatch that opens the picker, and the color's number beside it. */
export function ColorField({ label, value, token, path, tokens, mode, disabled, note, onEdit }: Props) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState<string | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const chain = (p: string) => resolve(tokens, p, mode).chain as string[]
  // Pointing a style at something that follows it would go round in circles.
  const colors = useMemo(() => (open ? (flatten(tokens) as FlatToken[]).filter((t) => t.type === 'color' && /^(color|palette)\./.test(t.path) && !(path && (resolve(tokens, t.path, mode).chain as string[]).includes(path)))
    .map((t) => ({ path: t.path, hex: String(resolve(tokens, t.path, mode).value) })) : []), [open, tokens, mode, path])
  const type = (raw: string) => {
    setText(raw)
    const hex = `#${raw.trim().replace(/^#/, '')}`.toUpperCase()
    if (/^#([0-9A-F]{6}|[0-9A-F]{8})$/.test(hex)) onEdit(hex)
  }
  const clear = /00$/.test(value.slice(7))
  return (
    <>
      <button ref={button} type="button" className={styles.swatch} style={{ ['--swatch' as string]: value }} disabled={disabled} aria-haspopup="dialog" aria-expanded={open} aria-label={`Pick a color: ${label}`} title="Pick a color" onClick={() => setOpen(!open)} />
      <input type="text" className={styles.input} aria-label={`${label} color number`} disabled={disabled} spellCheck={false} maxLength={9} value={text ?? (clear ? 'None' : value)} onFocus={(e) => e.target.select()} onChange={(e) => type(e.target.value)} onBlur={() => setText(null)} />
      {open && button.current && <ColorPicker anchor={button.current} value={value} current={(token && chain(token).find((p) => p.startsWith('color.'))) || token} colors={colors} onChange={onEdit} onUse={(p) => onEdit(`{${p}}`)} onClose={close} note={note} />}
    </>
  )
}
