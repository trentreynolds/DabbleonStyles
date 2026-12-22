import { changesBetween } from '../../scripts/lib/elements.mjs'
import { MODES, SIZES_KEY, USE, cssName, flatten, getToken, resolve } from '../../scripts/lib/tokens.mjs'
import { varIn } from './css'
import { tokenName, valueName } from './names'
import type { Change, FlatToken, Mode, PushRecord, Size, Token, Tokens, TokenValue, Touch, Use } from './types'

/** One thing that was changed, in words. */
export type Item = {
  path: string
  type: string
  what: string
  /** Changes a shared style, so it shows wherever that style is used. */
  shared: boolean
  before: Shown
  after: Shown
  /** "phone", "dark" and so on, when it is not the main value that changed. */
  when: string
  /** The rest, when one style changed on more than one screen size or theme. */
  also: { before: Shown; after: Shown; when: string }[]
}
type Shown = { text: string; color: string | null }
/** An element someone altered, with everything changed from it. */
export type Altered = { key: string; label: string; page: string | null; items: Item[]; waiting: PushRecord | null }

const WHAT: Record<string, string> = {
  color: 'Text color', size: 'Text size', weight: 'Text weight', font: 'Font', lineHeight: 'Line height', letterSpacing: 'Letter spacing', background: 'Background', gradient: 'Gradient', padding: 'Space inside',
  paddingY: 'Space inside, top and bottom', paddingX: 'Space inside, left and right', paddingTop: 'Space inside, top', paddingBottom: 'Space inside, bottom', paddingLeft: 'Space inside, left', paddingRight: 'Space inside, right',
  gap: 'Space between items', gapX: 'Space between items, across', gapY: 'Space between items, down', marginTop: 'Space above', marginBottom: 'Space below',
  borderWidth: 'Border thickness', borderColor: 'Border color', radius: 'Corners', shadow: 'Shadow', height: 'Height', width: 'Width', maxWidth: 'Widest it gets',
}
export const whatIs = (id: string) => WHAT[id.replace(/\d+$/, '')] ?? id

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const slots = (token: Token | null) => {
  const out = new Map<string, Mode>()
  const mode = (key: string, size: Size | null): Mode => ({ theme: /dark$/.test(key) ? 'dark' : 'light', world: /^(\$value|dark)$/.test(key) ? null : key.replace(/:dark$/, ''), size })
  const add = (key: string, size: Size | null) => out.set(`${key}|${size ?? ''}`, mode(key, size))
  add('$value', null)
  Object.keys(token?.$extensions?.[MODES] ?? {}).forEach((k) => add(k, null))
  for (const [size, keys] of Object.entries((token?.$extensions?.[SIZES_KEY] ?? {}) as Record<Size, object>)) Object.keys(keys).forEach((k) => add(k, size as Size))
  return out
}
const describe = (type: string, value: TokenValue | null) => ({ text: value === null ? 'none' : valueName(value), color: type === 'color' && typeof value === 'string' ? value : null })

export function itemFor({ path, type, before, after }: Change, site: Tokens, draft: Tokens): Item {
  const use = after?.$extensions?.[USE] as Use | undefined
  const value = (tokens: Tokens, p: string, mode: Mode) => { try { return resolve(tokens, p, mode).value as TokenValue } catch { return null } }
  // A new style for one element replaces what the CSS said, usually a shared style.
  const variable = varIn(use?.was ?? '')
  const from = before ? path : variable ? (flatten(site) as FlatToken[]).find((t) => cssName(t.path) === variable)?.path : undefined
  const old = (mode: Mode) => (from ? value(site, from, mode) : use?.was || null)
  const all = new Map([...slots(after), ...slots(before)])
  const words = (m: Mode) => [m.size && `on ${m.size}`, m.theme === 'dark' && 'in dark', m.world && `on ${m.world} pages`].filter(Boolean).join(', ')
  const row = (m: Mode) => ({ before: describe(type, old(m)), after: describe(type, value(draft, path, m)), when: words(m) })
  const [first = row({ theme: 'light', world: null, size: null }), ...also] = [...all.values()].filter((m) => !same(old(m), value(draft, path, m))).map(row)
  return {
    path, type, shared: !path.startsWith('local.'), what: path.startsWith('local.') ? whatIs(path.split('.').at(-1)!) : tokenName(path),
    // A phone or dark value that only follows the main one is the same change.
    ...first, also: also.filter((r) => r.after.text !== first.after.text),
  }
}

/** Everything in the draft that the site doesn't have yet, listed by the element it was changed from. */
export function alteredElements(site: Tokens, draft: Tokens, touched: Record<string, Touch>, pushes: PushRecord[]): Altered[] {
  const out = new Map<string, Altered>()
  for (const change of (changesBetween(site, draft) as Change[]).filter((c) => c.after)) {
    const use = change.after!.$extensions?.[USE] as Use | undefined
    const touch = touched[change.path] ?? { key: use ? `${use.file}|${use.selector}` : change.path, label: use?.label ?? tokenName(change.path), page: null }
    // Already pushed exactly like this, and not merged yet.
    const waiting = pushes.findLast((p) => p.prUrl && !p.done && p.sent && change.path in p.sent && same(p.sent[change.path], getToken(draft, change.path))) ?? null
    const key = `${touch.key}${waiting ? `|${waiting.id}` : ''}`
    const element = out.get(key) ?? { key, label: touch.label, page: touch.page, items: [], waiting }
    element.items.push(itemFor(change, site, draft))
    out.set(key, element)
  }
  return [...out.values()]
}

/** The same list as plain text, for a commit or a pull request. */
export const describeChanges = (site: Tokens, next: Tokens, touched: Record<string, Touch>) => alteredElements(site, next, touched, []).map(({ label, items }) =>
  [label, ...items.map((i) => `- ${i.what}${i.when && `, ${i.when}`}${i.shared ? ', everywhere it’s used' : ''}: ${i.before.text} → ${i.after.text}${i.also.map((r) => `; ${r.when} ${r.before.text} → ${r.after.text}`).join('')}`)].join('\n')).join('\n\n')
