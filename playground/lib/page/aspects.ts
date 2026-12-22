import { leaves, parts, type Decl, type Leaf, type Place } from '../css'
import type { TokenValue } from '../types'

/* The things about an element that can be changed, and where CSS keeps them. */

export type Kind = 'color' | 'length' | 'spacing' | 'number' | 'font' | 'weight' | 'shadow'
export type Section = 'Text' | 'Background' | 'Spacing' | 'Border' | 'Width and height'
export type Aspect = {
  id: string
  label: string
  section: Section
  kind: Kind
  /** Token type, and the group whose steps are offered for it. */
  type: string
  scale?: string
  longhands: string[]
  /** What to write when nothing sets it yet. */
  prop: string
  also?: Decl[]
  inherits?: boolean
  range?: [min: number, max: number, step: number]
}

const color = { kind: 'color', type: 'color' } as const
const space = { kind: 'length', type: 'dimension', scale: 'space', section: 'Spacing' } as const
export const ASPECTS: Aspect[] = [
  { id: 'color', label: 'Color', section: 'Text', ...color, longhands: ['color'], prop: 'color', inherits: true },
  { id: 'size', label: 'Size', section: 'Text', kind: 'length', type: 'dimension', scale: 'typeScale', longhands: ['font-size'], prop: 'font-size', inherits: true, range: [13, 120, 1] },
  { id: 'weight', label: 'Weight', section: 'Text', kind: 'weight', type: 'fontWeight', longhands: ['font-weight'], prop: 'font-weight', inherits: true },
  { id: 'font', label: 'Font', section: 'Text', kind: 'font', type: 'fontFamily', longhands: ['font-family'], prop: 'font-family', inherits: true },
  { id: 'lineHeight', label: 'Line height', section: 'Text', kind: 'number', type: 'number', scale: 'lineHeight', longhands: ['line-height'], prop: 'line-height', inherits: true, range: [0.9, 2.2, 0.05] },
  { id: 'letterSpacing', label: 'Letter spacing', section: 'Text', kind: 'spacing', type: 'dimension', scale: 'letterSpacing', longhands: ['letter-spacing'], prop: 'letter-spacing', inherits: true, range: [-0.05, 0.3, 0.005] },

  { id: 'background', label: 'Color', section: 'Background', ...color, longhands: ['background-color'], prop: 'background-color' },

  { id: 'padding', label: 'Inside, all sides', ...space, longhands: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'], prop: 'padding', range: [0, 128, 1] },
  { id: 'paddingY', label: 'Inside, top and bottom', ...space, longhands: ['padding-top', 'padding-bottom'], prop: 'padding-block', range: [0, 128, 1] },
  { id: 'paddingTop', label: 'Inside, top', ...space, longhands: ['padding-top'], prop: 'padding-top', range: [0, 160, 1] },
  { id: 'paddingBottom', label: 'Inside, bottom', ...space, longhands: ['padding-bottom'], prop: 'padding-bottom', range: [0, 160, 1] },
  { id: 'paddingX', label: 'Inside, left and right', ...space, longhands: ['padding-left', 'padding-right'], prop: 'padding-inline', range: [0, 128, 1] },
  { id: 'paddingLeft', label: 'Inside, left', ...space, longhands: ['padding-left'], prop: 'padding-left', range: [0, 160, 1] },
  { id: 'paddingRight', label: 'Inside, right', ...space, longhands: ['padding-right'], prop: 'padding-right', range: [0, 160, 1] },
  { id: 'gap', label: 'Between items', ...space, longhands: ['row-gap', 'column-gap'], prop: 'gap', range: [0, 96, 1] },
  { id: 'gapX', label: 'Between items, across', ...space, longhands: ['column-gap'], prop: 'column-gap', range: [0, 96, 1] },
  { id: 'gapY', label: 'Between items, down', ...space, longhands: ['row-gap'], prop: 'row-gap', range: [0, 96, 1] },
  { id: 'marginTop', label: 'Above', ...space, longhands: ['margin-top'], prop: 'margin-top', range: [0, 160, 1] },
  { id: 'marginBottom', label: 'Below', ...space, longhands: ['margin-bottom'], prop: 'margin-bottom', range: [0, 160, 1] },

  { id: 'borderWidth', label: 'Thickness', section: 'Border', kind: 'length', type: 'dimension', scale: 'borderWidth', longhands: ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'], prop: 'border-width', also: [['border-style', 'solid'], ['border-color', 'currentColor']], range: [0, 12, 0.5] },
  { id: 'borderColor', label: 'Color', section: 'Border', ...color, longhands: ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'], prop: 'border-color' },
  { id: 'radius', label: 'Corners', section: 'Border', kind: 'length', type: 'dimension', scale: 'radius', longhands: ['border-top-left-radius'], prop: 'border-radius', range: [0, 48, 1] },
  { id: 'shadow', label: 'Shadow', section: 'Border', kind: 'shadow', type: 'shadow', scale: 'shadow', longhands: ['box-shadow'], prop: 'box-shadow' },

  { id: 'height', label: 'Height', section: 'Width and height', kind: 'length', type: 'dimension', longhands: ['height'], prop: 'height', range: [8, 640, 1] },
  { id: 'width', label: 'Width', section: 'Width and height', kind: 'length', type: 'dimension', longhands: ['width'], prop: 'width', range: [8, 1280, 1] },
  { id: 'maxWidth', label: 'Widest it gets', section: 'Width and height', kind: 'length', type: 'dimension', longhands: ['max-width'], prop: 'max-width', range: [160, 1600, 4] },
]
export const aspect = (id: string) => ASPECTS.find((a) => a.id === id)!

const SIDES = ['top', 'right', 'bottom', 'left']
const PAIRS: Record<string, string[]> = { block: ['top', 'bottom'], inline: ['left', 'right'] }
const LOGICAL: Record<string, string> = { 'block-start': 'top', 'block-end': 'bottom', 'inline-start': 'left', 'inline-end': 'right' }
const STYLE = /^(none|hidden|solid|dashed|dotted|double|groove|ridge|inset|outset)$/

/** "a b" for four sides, in the order CSS reads them. */
const side = (all: number[], name: string) => {
  const i = SIDES.indexOf(name)
  return all[i] ?? all[i === 3 ? 1 : i - 2] ?? all[0]
}

/**
 * Which part of a declaration sets a longhand: its number, "unset" when the
 * declaration sets it without saying so (border: 0 also resets the color), or
 * null when the declaration has nothing to do with it.
 */
export function partFor(prop: string, value: string, longhand: string, kindOf: (text: string) => 'color' | 'length' | 'other'): number | 'unset' | null {
  const all = parts(value).map((_, i) => i)
  if (prop === longhand) return all.length > 1 && longhand !== 'font-family' && longhand !== 'box-shadow' ? null : 0

  const box = longhand.match(/^(padding|margin)-(top|right|bottom|left)$/)
  if (box) {
    const [, name, which] = box
    if (prop === name) return side(all, which)
    const rest = prop.startsWith(`${name}-`) ? prop.slice(name.length + 1) : ''
    if (PAIRS[rest]?.includes(which)) return all[PAIRS[rest].indexOf(which)] ?? all[0]
    return LOGICAL[rest] === which ? 0 : null
  }
  if (longhand === 'row-gap' || longhand === 'column-gap') return prop === 'gap' ? (longhand === 'row-gap' ? 0 : (all[1] ?? 0)) : null
  if (longhand.endsWith('-radius')) return prop === 'border-radius' ? 0 : null
  if (longhand === 'background-color') {
    if (prop !== 'background') return null
    const found = parts(value).findIndex((p) => kindOf(p.text) === 'color')
    return found < 0 ? 'unset' : found
  }
  if (longhand.startsWith('font-') || longhand === 'line-height') return prop === 'font' ? 'unset' : null

  const border = longhand.match(/^border-(top|right|bottom|left)-(width|color)$/)
  if (border) {
    const [, which, what] = border
    if (prop === `border-${what}`) return side(all, which)
    const rest = prop.slice(7)
    const whole = prop === 'border' || rest === which || PAIRS[rest]?.includes(which) || LOGICAL[rest] === which
    if (!whole) return null
    const found = parts(value).findIndex((p) => !STYLE.test(p.text) && kindOf(p.text) === (what === 'width' ? 'length' : 'color'))
    return found < 0 ? 'unset' : found
  }
  return null
}

/**
 * The narrowest spot in a part that decides what is on screen: the part itself
 * when it is one value, the leaf that is winning in max(), min() or clamp(), or
 * the whole part when it is worked out some other way.
 */
export function placeIn(part: Leaf, index: number, matches: (leaf: string) => boolean): Place {
  const inner = leaves(part.text)
  if (inner.length === 1 && inner[0].text === part.text) return [index, null]
  if (/^(max|min|clamp)\(/.test(part.text)) {
    const winning = inner.findIndex((l) => matches(l.text))
    if (winning >= 0) return [index, winning]
  }
  return [index, null]
}

const byte = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0').toUpperCase()

/** A computed color as #RRGGBB, with alpha only when there is some. Null if it is in a form this can't read. */
export function toHex(css: string): string | null {
  const rgb = css.match(/^rgba?\(([^)]+)\)$/)?.[1].split(/[\s,/]+/).filter(Boolean)
  const srgb = css.match(/^color\(srgb ([^)]+)\)$/)?.[1].split(/[\s/]+/).filter(Boolean)
  const raw = rgb ?? srgb?.map((v, i) => (i < 3 ? String(Number(v) * 255) : v))
  if (!raw || raw.length < 3) return /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(css) ? css.toUpperCase() : null
  const alpha = raw[3] === undefined ? 1 : raw[3].endsWith('%') ? parseFloat(raw[3]) / 100 : Number(raw[3])
  return `#${raw.slice(0, 3).map((v) => byte(Number(v))).join('')}${alpha < 1 ? byte(alpha * 255) : ''}`
}

const channel = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const luminance = (hex: string) => [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
/** WCAG contrast between two solid colors, from 1 to 21. */
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

export const sameValue = (a: TokenValue | undefined, b: TokenValue | undefined) => JSON.stringify(a) === JSON.stringify(b)
