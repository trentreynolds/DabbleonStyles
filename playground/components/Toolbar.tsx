'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { resolve } from '../../scripts/lib/tokens.mjs'
import { plural, tokenName, valueName } from '../lib/names'
import type { Section } from '../lib/page/aspects'
import type { State } from '../lib/page/cascade'
import { stepsFor, targetOf, type Scope } from '../lib/page/edit'
import { styleName, type Field, type Inspection } from '../lib/page/view'
import type { Mode, Size, Tokens, TokenValue } from '../lib/types'
import { ColorField } from './ColorField'
import { Segmented } from './Segmented'
import styles from './studio.module.css'

const SECTIONS: Section[] = ['Text', 'Background', 'Spacing', 'Border', 'Width and height']

type Props = {
  found: Inspection
  tokens: Tokens
  mode: Mode
  size: Size
  scope: Scope
  sizeOnly: boolean
  readOnly: boolean
  /** Address of the page this element links to, when it is one of the site's own. */
  link: string | null
  onScope: (scope: Scope) => void
  onSizeOnly: (on: boolean) => void
  onState: (state: State) => void
  onEdit: (field: Field, value: TokenValue) => void
  onSelect: (el: Element) => void
  onHighlight: (field: Field | null) => void
  onToggle: () => void
  onOpen: (path: string) => void
  onClose: () => void
}

/** Everything that can be changed about the selected element, and nothing else. */
export function Toolbar({ found, tokens, mode, size, scope, sizeOnly, readOnly, link, onScope, onSizeOnly, onState, onEdit, onSelect, onHighlight, onToggle, onOpen, onClose }: Props) {
  const [more, setMore] = useState(false)
  const { fields, name, trail } = found
  const main = fields.filter((f) => f.main)
  const shown = more || !main.length ? fields : main
  const waiting = main.length ? fields.length - main.length : 0
  const here = Math.max(1, ...fields.filter((f) => f.only && !f.note).map((f) => f.onlyCount))
  const noun = name.noun.toLowerCase()

  return (
    <section className={styles.tools} aria-label={`Change ${name.label}`}>
      <header>
        <div className={styles.toolsTitle}>
          {trail.length > 0 && <nav aria-label="What it is inside">{trail.map((t, i) => <span key={i}><button type="button" onClick={() => onSelect(t.el)}>{t.noun}</button> › </span>)}</nav>}
          <h2>{name.label}</h2>
        </div>
        <div className={styles.scope}>
          <span>Change</span>
          <Segmented label="How far a change reaches" options={[{ value: 'only', label: here === 1 ? `Only this ${noun}` : `These ${here} ${plural(noun, here)}` }, { value: 'everywhere', label: 'Everywhere it’s used' }]} value={scope} onChange={onScope} />
        </div>
        {size !== 'desktop' && <Segmented label="Screen sizes" options={[{ value: 'all', label: 'All screens' }, { value: 'one', label: `Only ${size}s` }]} value={sizeOnly ? 'one' : 'all'} onChange={(v) => onSizeOnly(v === 'one')} />}
        {found.opens && <button type="button" className={styles.button} onClick={onToggle}>{found.opens.open ? 'Close it' : 'Open it'}</button>}
        {link && <button type="button" className={styles.button} onClick={() => onOpen(link)}>Go to this page</button>}
        {found.hasHover && <Segmented label="How it is shown" options={[{ value: 'normal', label: 'Normal' }, { value: 'hover', label: 'Pointed at' }]} value={found.state} onChange={onState} />}
        <button type="button" className={styles.close} aria-label="Close and deselect" title="Close (Esc)" onClick={onClose}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
        </button>
      </header>

      <fieldset className={styles.fields} disabled={readOnly}>
        {SECTIONS.map((section) => {
          const list = shown.filter((f) => f.section === section)
          return list.length > 0 && (
            <div key={section} className={styles.section}>
              <h3>{section}</h3>
              <div>
                {list.map((f) => (
                  <FieldRow key={f.id} field={f} faint={f.id === 'color' && Boolean(found.contrast && found.contrast.ratio < found.contrast.enough)} tokens={tokens} mode={mode} scope={scope} onHighlight={onHighlight}>
                    <Control field={f} tokens={tokens} mode={mode} contrast={f.id === 'color' ? found.contrast : null} disabled={!targetOf(f, scope)} path={targetOf(f, scope)?.path} onEdit={(v) => onEdit(f, v)} />
                  </FieldRow>
                ))}
              </div>
            </div>
          )
        })}
        {!fields.length && <p>Nothing here has a look of its own. Choose what it is inside, above.</p>}
        {waiting > 0 && <button type="button" className={styles.more} aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Show less' : 'More options'}</button>}
      </fieldset>
    </section>
  )
}

/** A label, its control, and one line saying which style it is and how far a change goes. */
function FieldRow({ field: f, faint, tokens, mode, scope, onHighlight, children }: { field: Field; faint: boolean; tokens: Tokens; mode: Mode; scope: Scope; onHighlight: (f: Field | null) => void; children: ReactNode }) {
  const target = targetOf(f, scope)
  const wide = Boolean(target && f.everywhere && target.path === f.everywhere.path)
  const say = !target ? 'Set in the page’s own code'
    : wide ? `${scope === 'only' ? 'Shared: changes' : 'Changes'} ${tokenName(f.everywhere!.path)} in ${f.everywhere!.count} ${f.everywhere!.count === 1 ? 'place' : 'places'} here`
    : f.note || (f.kind === 'color' && f.token && !faint ? styleName(f, tokens, mode) : '')
  return (
    <div className={styles.field} data-wide={wide || undefined} onPointerEnter={() => onHighlight(wide ? f : null)} onPointerLeave={() => onHighlight(null)} onFocus={() => onHighlight(wide ? f : null)} onBlur={() => onHighlight(null)}>
      <span className={styles.fieldLabel}>{f.label}</span>
      {children}
      {say && <span className={styles.say}>{say}</span>}
    </div>
  )
}

type ControlProps = { field: Field; tokens: Tokens; mode: Mode; contrast: Inspection['contrast']; disabled: boolean; path?: string; onEdit: (value: TokenValue) => void }

function Control({ field: f, tokens, mode, contrast, disabled, path, onEdit }: ControlProps) {
  // A step itself is changed by its number; pointing it at another step would only confuse.
  const isStep = path?.split('.')[0] === f.scale && f.kind !== 'shadow'
  const steps = useMemo(() => (f.kind === 'color' || f.kind === 'weight' || isStep ? [] : stepsFor(tokens, f, mode, path)), [f, tokens, mode, path, isStep])
  if (f.kind === 'color') return (
    <div className={styles.colorRow}>
      <ColorField label={f.section} value={f.value as string} token={f.token} path={path} tokens={tokens} mode={mode} disabled={disabled} note={contrast && <Contrast {...contrast} />} onEdit={onEdit} />
      {contrast && contrast.ratio < contrast.enough && <Contrast {...contrast} />}
    </div>
  )
  if (f.kind === 'weight') return <fieldset className={styles.bare} disabled={disabled}><Segmented label="Weight" options={[{ value: 400, label: 'Regular' }, { value: 600, label: 'SemiBold' }]} value={f.value as number} onChange={onEdit} /></fieldset>

  const same = steps.find((s) => JSON.stringify(s.value) === JSON.stringify(f.value)) ?? steps.find((s) => s.path === f.token)
  if (f.kind === 'font' || f.kind === 'shadow') {
    const chosen = f.kind === 'font' ? steps.find((s) => (s.value as string[])[0] === (f.value as string[])[0]) : steps.find((s) => s.path === f.token) ?? steps.find((s) => s.path === `${f.scale}.none` && !f.token)
    const follows = f.token ? (resolve(tokens, f.token, mode).chain as string[]) : []
    const itself = path && !path.startsWith('local.') && (path.startsWith('font.') || path.startsWith(`${f.scale}.`)) ? path : null
    const picked = itself ? undefined : steps.find((s) => follows.includes(s.path)) ?? chosen
    return (
      <select className={styles.input} aria-label={f.label} disabled={disabled} value={picked?.path ?? ''} onChange={(e) => onEdit(`{${e.target.value}}`)}>
        {!picked && <option value="">{itself ? tokenName(itself) : ''}{f.kind === 'font' ? (itself ? ` (${valueName(f.value)})` : valueName(f.value)) : itself ? '' : 'Custom'}</option>}
        {steps.map((s) => <option key={s.path} value={s.path}>{f.kind === 'font' ? `${tokenName(s.path)} (${valueName(s.value)})` : tokenName(s.path)}</option>)}
      </select>
    )
  }

  const text = String(f.value)
  const unit = text.replace(/^-?[\d.]+/, '')
  const n = parseFloat(text)
  const [min, max, step] = f.range!
  const send = (next: number) => onEdit(f.kind === 'number' ? next : `${next}${unit || 'px'}`)
  return (
    <>
      <div className={styles.slide}>
        <input type="range" aria-label={`${f.label} slider`} disabled={disabled} min={Math.min(min, n)} max={max} step={step} value={Math.min(max, n)} onChange={(e) => send(Number(e.target.value))} />
        <NumberBox label={f.label} disabled={disabled} step={step} value={n} onChange={send} />
        <span className={styles.unit}>{unit}</span>
      </div>
      {steps.length > 0 && (
        <select className={styles.step} aria-label={`${f.label}, from your site’s styles`} disabled={disabled} value={same?.path ?? ''} onChange={(e) => onEdit(`{${e.target.value}}`)}>
          {!same && <option value="">Custom</option>}
          {steps.map((s) => <option key={s.path} value={s.path}>{tokenName(s.path)}, {valueName(s.value)}</option>)}
        </select>
      )}
    </>
  )
}

export function NumberBox({ label, value, step, disabled, onChange }: { label: string; value: number; step: number; disabled?: boolean; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = Math.abs(value) < 100 ? Number(value.toFixed(3)) : Math.round(value)
  return (
    <input type="number" className={`${styles.input} ${styles.number}`} aria-label={label} disabled={disabled} step={step} value={draft ?? shown}
      onChange={(e) => { setDraft(e.target.value); if (e.target.value.trim() !== '' && Number.isFinite(Number(e.target.value))) onChange(Number(e.target.value)) }} onBlur={() => setDraft(null)} />
  )
}

function Contrast({ ratio, enough }: { ratio: number; enough: number }) {
  const good = ratio >= enough
  return <p className={styles.contrast} data-good={good}>{good ? 'Easy to read here' : 'Hard to read here'}: contrast {ratio.toFixed(1)}{good ? '' : `, aim for ${enough}`}.</p>
}
