'use client'

import { useState } from 'react'
import { FONTS, rangeFor } from '../lib/groups'
import type { ShadowValue, TokenValue } from '../lib/types'
import styles from './studio.module.css'

type Edit<T> = { path: string; value: T; onChange: (value: T) => void }

export function ValueEditor({ path, type, value, onChange }: Edit<TokenValue> & { type: string }) {
  switch (type) {
    case 'color': return <ColorEditor path={path} value={value as string} onChange={onChange} />
    case 'dimension': return <DimensionEditor path={path} value={value as string} onChange={onChange} />
    case 'number': return <NumberEditor path={path} value={value as number} onChange={onChange} {...rangeFor(path, '')} />
    case 'fontFamily': return <FontEditor path={path} value={value as string[]} onChange={onChange} />
    case 'shadow': return <ShadowEditor path={path} value={value as ShadowValue} onChange={onChange} />
    case 'fontWeight':
      return (
        <select className={styles.select} aria-label={path} value={String(value)} onChange={(e) => onChange(Number(e.target.value))}>
          <option value="400">400 Regular</option>
          <option value="600">600 SemiBold</option>
        </select>
      )
    default: return <span className={styles.resolved}>{String(value)}</span>
  }
}

function ColorEditor({ path, value, onChange }: Edit<string>) {
  const alpha = value.slice(7)
  const [draft, setDraft] = useState<string | null>(null)
  const commit = (text: string) => {
    setDraft(text)
    const hex = `#${text.trim().replace(/^#/, '')}`.toUpperCase()
    if (/^#([0-9A-F]{6}|[0-9A-F]{8})$/.test(hex)) onChange(hex)
  }
  return (
    <div className={styles.editor}>
      <input type="color" aria-label={`${path} color`} value={value.slice(0, 7).toLowerCase()} onChange={(e) => { setDraft(null); onChange(e.target.value.toUpperCase() + alpha) }} />
      <input type="text" className={styles.hex} aria-label={`${path} hex`} spellCheck={false} maxLength={9} value={draft ?? value} onChange={(e) => commit(e.target.value)} onBlur={() => setDraft(null)} />
    </div>
  )
}

function DimensionEditor({ path, value, onChange }: Edit<string>) {
  const unit = value.replace(/^-?[\d.]+/, '')
  return <NumberEditor path={path} value={parseFloat(value)} unit={unit} onChange={(n) => onChange(`${n}${unit}`)} {...rangeFor(path, unit)} />
}

function NumberEditor({ path, value, unit = '', min, max, step, onChange }: Edit<number> & { unit?: string; min: number; max: number; step: number }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = (text: string) => {
    setDraft(text)
    if (text.trim() !== '' && Number.isFinite(Number(text))) onChange(Number(text))
  }
  return (
    <div className={styles.editor}>
      <input type="range" aria-label={`${path} slider`} min={min} max={max} step={step} value={value} onChange={(e) => { setDraft(null); onChange(Number(e.target.value)) }} />
      <input type="number" className={styles.number} aria-label={path} step={step} value={draft ?? value} onChange={(e) => commit(e.target.value)} onBlur={() => setDraft(null)} />
      <span className={styles.unit}>{unit}</span>
    </div>
  )
}

function FontEditor({ path, value, onChange }: Edit<string[]>) {
  const known = FONTS.findIndex((f) => f.stack[0] === value[0])
  return (
    <select className={styles.select} aria-label={path} value={known} onChange={(e) => onChange(FONTS[Number(e.target.value)].stack)}>
      {known === -1 && <option value={-1}>{value[0]}</option>}
      {FONTS.map((f, i) => <option key={f.label} value={i}>{f.label}</option>)}
    </select>
  )
}

function ShadowEditor({ path, value, onChange }: Edit<ShadowValue>) {
  const color = value.color.slice(0, 7)
  const opacity = Math.round((parseInt(value.color.slice(7) || 'FF', 16) / 255) * 100)
  const alphaHex = (percent: number) => Math.round((Math.min(100, Math.max(0, percent)) / 100) * 255).toString(16).padStart(2, '0').toUpperCase()
  const parts = [
    ['offsetX', 'X', -32, 32],
    ['offsetY', 'Y', -32, 48],
    ['blur', 'Blur', 0, 80],
    ['spread', 'Spread', -24, 24],
  ] as const
  return (
    <div className={styles.shadow}>
      {parts.map(([key, label, min, max]) => (
        <div key={key} className={styles.shadowPart}>
          <span>{label}</span>
          <NumberEditor path={`${path} ${label}`} unit="px" min={min} max={max} step={1} value={parseFloat(value[key])} onChange={(n) => onChange({ ...value, [key]: `${key === 'blur' ? Math.max(0, n) : n}px` })} />
        </div>
      ))}
      <div className={styles.shadowPart}>
        <span>Opacity</span>
        <NumberEditor path={`${path} opacity`} unit="%" min={0} max={100} step={1} value={opacity} onChange={(n) => onChange({ ...value, color: color + alphaHex(n) })} />
      </div>
      <div className={styles.shadowPart}>
        <span>Color</span>
        <ColorEditor path={path} value={color} onChange={(c) => onChange({ ...value, color: c.slice(0, 7) + alphaHex(opacity) })} />
      </div>
    </div>
  )
}
