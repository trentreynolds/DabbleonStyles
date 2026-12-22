'use client'

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { tokenName } from '../lib/names'
import styles from './studio.module.css'

type Hsv = { h: number; s: number; v: number }
const GAP = 12
const clamp = (n: number, max = 1) => Math.min(max, Math.max(0, n))

function toHsv(hex: string): Hsv {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: h * 60, s: max ? d / max : 0, v: max }
}
function toHex({ h, s, v }: Hsv): string {
  const f = (n: number) => { const k = (n + h / 60) % 6; return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0') }
  return `#${f(5)}${f(3)}${f(1)}`.toUpperCase()
}
const alphaOf = (hex: string) => (hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1)
const withAlpha = (hex: string, a: number) => (a >= 1 ? hex : hex + Math.round(a * 255).toString(16).padStart(2, '0').toUpperCase())

export type SiteColor = { path: string; hex: string }
type Props = {
  value: string
  /** The site style in use, if the color comes from one. */
  current: string | null
  colors: SiteColor[]
  onChange: (hex: string) => void
  onUse: (path: string) => void
  onClose: () => void
  /** What opened it, to sit beside. */
  anchor: HTMLElement
  note?: ReactNode
}

export function ColorPicker({ value, current, colors, onChange, onUse, onClose, anchor, note }: Props) {
  const [hsv, setHsv] = useState(() => toHsv(value))
  const [text, setText] = useState<string | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const square = useRef<HTMLDivElement>(null)
  const sent = useRef(value)
  const alpha = alphaOf(value)

  // Follows changes made elsewhere, but not its own, so gray keeps its hue.
  useEffect(() => { if (value !== sent.current) { sent.current = value; setHsv(toHsv(value)); setText(null) } }, [value])

  useLayoutEffect(() => {
    const [from, own] = [anchor.getBoundingClientRect(), panel.current!.getBoundingClientRect()]
    const most = window.innerWidth - own.width - GAP
    const above = from.top - own.height - 8
    const top = Math.max(GAP, above > GAP ? above : Math.min(from.bottom + 8, window.innerHeight - own.height - GAP))
    // Beside what is being recolored rather than on top of it. When that fills
    // the preview, the far side of the window is the least in the way.
    const keep = document.querySelector('[data-kind="selected"]:not([hidden])')?.getBoundingClientRect()
    const hides = (left: number) => keep && left < keep.right && left + own.width > keep.left && top < keep.bottom && top + own.height > keep.top
    const start = Math.max(GAP, Math.min(from.left, most))
    const left = [start, keep ? keep.right + GAP : start, keep ? keep.left - own.width - GAP : start].find((x) => x >= GAP && x <= most && !hides(x)) ?? most
    panel.current!.style.left = `${left}px`
    panel.current!.style.top = `${top}px`
    square.current!.focus()
  }, [anchor])
  useEffect(() => {
    const outside = (e: Event) => { if (!panel.current!.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose() }
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); anchor.focus() } }
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('keydown', key, true)
    return () => { window.removeEventListener('pointerdown', outside, true); window.removeEventListener('keydown', key, true) }
  }, [anchor, onClose])

  const send = (hex: string) => { sent.current = hex; onChange(hex) }
  // Starting from see-through, a picked color is meant to be seen.
  const move = (next: Hsv) => { setHsv(next); setText(null); send(withAlpha(toHex(next), alpha || 1)) }
  const drag = (e: PointerEvent) => {
    if (e.type === 'pointerdown') square.current!.setPointerCapture(e.pointerId)
    else if (!e.buttons) return
    const r = square.current!.getBoundingClientRect()
    move({ ...hsv, s: clamp((e.clientX - r.left) / r.width), v: 1 - clamp((e.clientY - r.top) / r.height) })
  }
  const nudge = (e: KeyboardEvent) => {
    const by = e.shiftKey ? 0.1 : 0.01
    const step = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, by], ArrowDown: [0, -by] }[e.key]
    if (!step) return
    e.preventDefault()
    move({ ...hsv, s: clamp(hsv.s + step[0]), v: clamp(hsv.v + step[1]) })
  }
  const type = (raw: string) => {
    setText(raw)
    let hex = raw.trim().replace(/^#/, '').toUpperCase()
    if (/^[0-9A-F]{3}$/.test(hex)) hex = [...hex].map((c) => c + c).join('')
    if (/^([0-9A-F]{6}|[0-9A-F]{8})$/.test(hex)) { setHsv(toHsv(`#${hex}`)); send(`#${hex}`) }
  }

  const roles = colors.filter((c) => c.path.startsWith('color.') && c.hex.length === 7)
  const palette = colors.filter((c) => c.path.startsWith('palette.') && c.hex.length === 7)
  const swatches = (list: SiteColor[]) => (
    <div className={styles.siteColors}>
      {list.map((c) => <button key={c.path} type="button" title={`${tokenName(c.path)}, ${c.hex}`} aria-label={`${tokenName(c.path)}, ${c.hex}`} aria-pressed={c.path === current} style={{ background: c.hex }} onClick={() => onUse(c.path)} />)}
    </div>
  )
  return (
    <div ref={panel} className={styles.colorPicker} role="dialog" aria-label="Color picker">
      <div ref={square} className={styles.square} tabIndex={0} role="slider" aria-label="Color. Left and right change how strong it is, up and down how bright." aria-valuetext={toHex(hsv)} aria-valuenow={Math.round(hsv.s * 100)}
        style={{ ['--hue' as string]: toHex({ h: hsv.h, s: 1, v: 1 }) }} onPointerDown={drag} onPointerMove={drag} onKeyDown={nudge}>
        <span style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: toHex(hsv) }} />
      </div>
      <input type="range" className={styles.hue} aria-label="Hue" min={0} max={359} value={Math.round(hsv.h)} onChange={(e) => move({ ...hsv, h: Number(e.target.value) })} />
      {alpha > 0 && alpha < 1 && (
        <label className={styles.inline}>Opacity
          <input type="range" min={1} max={100} value={Math.round(alpha * 100)} onChange={(e) => send(withAlpha(value.slice(0, 7), Number(e.target.value) / 100))} />
        </label>
      )}
      <div className={styles.hexRow}>
        <span className={styles.swatch} style={{ ['--swatch' as string]: value }} />
        <input type="text" className={styles.input} aria-label="Color number" spellCheck={false} maxLength={9} value={text ?? value} onChange={(e) => type(e.target.value)} onBlur={() => setText(null)} />
        <button type="button" className={styles.button} onClick={onClose}>Done</button>
      </div>
      {note}
      {roles.length > 0 && <><h4>Your site’s colors</h4>{swatches(roles)}</>}
      {palette.length > 0 && <details><summary>Every shade</summary>{swatches(palette)}</details>}
    </div>
  )
}
