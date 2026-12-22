import { USE, aliasOf, cssName, flatten, getToken, rawValue, resolve, toCss } from '../../../scripts/lib/tokens.mjs'
import { applyUse, at, leaves, normalMedia, normalSelector, parts, ruleKey, usesVar, varIn, type Decl, type Place, type SourceIndex, type Use } from '../css'
import { human, nameOf, tokenName, type ElementName } from '../names'
import type { FlatToken, Mode, Size, Theme, Tokens, TokenValue, Touch } from '../types'
import { ASPECTS, aspect, contrast, partFor, placeIn, toHex, type Aspect } from './aspects'
import { HOVERED, matching, readRules, type LiveRule, type State } from './cascade'

/** Where an edit goes when it is only for this. */
export type Target = { path: string; use: Use | null }
export type Field = Aspect & {
  value: TokenValue
  /** The style it takes its value from, if it takes one. */
  token: string | null
  /** Set by something, rather than being the browser's own default. */
  set: boolean
  only: Target | null
  /** Elements an edit to `only` changes, and to `everywhere`. */
  onlyCount: number
  everywhere: { path: string; count: number } | null
  /** Changing the shared style is the same as changing only this, because nothing else uses it. */
  sole: boolean
  note: string
  /** Worth showing at once. The rest wait behind "More options". */
  main: boolean
}
export type Inspection = {
  el: Element
  name: ElementName
  touch: Omit<Touch, 'page'>
  trail: { el: Element; noun: string }[]
  fields: Field[]
  hasHover: boolean
  state: State
  world: string | null
  /** A menu or pop-up this element opens. */
  opens: { el: Element; open: boolean } | null
  contrast: { ratio: number; enough: number } | null
}
type Winner = { rule: LiveRule | null; el: Element; prop: string; value: string; part: number | 'unset'; hover: boolean }

const visible = (el: Element) => el.getClientRects().length > 0 && el.ownerDocument.defaultView!.getComputedStyle(el).visibility !== 'hidden'
const FORM = /^(input|textarea|select|button)$/
const hasOwnText = (el: Element) => FORM.test(el.localName) || [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())

/** The page in the preview: what is on it, what styles it, and the draft drawn over it. */
export class PageView {
  readonly rules: LiveRule[]
  private prefixes: [string, string][]
  private style: HTMLStyleElement
  private tokens: Tokens = {}
  private byVariable = new Map<string, FlatToken>()
  private edited = new Set<LiveRule>()
  private refs = new Map<string, WeakRef<Element>>()
  private refOf = new WeakMap<Element, string>()

  /** The theme the page asks for itself, whatever the visitor's own setting. */
  readonly pinned: string

  constructor(readonly doc: Document, readonly sources: SourceIndex) {
    const root = doc.documentElement.dataset
    this.pinned = root.studioPinned ??= root.theme ?? ''
    const { rules, prefixes } = readRules(doc, sources)
    this.rules = rules
    this.prefixes = prefixes
    const still = doc.createElement('style')
    still.setAttribute('data-studio', '')
    // Edits land at once instead of easing in.
    still.textContent = '*, *::before, *::after { transition: none !important; }'
    this.style = doc.createElement('style')
    this.style.setAttribute('data-studio', '')
    doc.head.append(still, this.style)
  }

  private get window() { return this.doc.defaultView! }

  /** Shows a draft, or the page as it really is when given nothing. */
  draw(tokens: Tokens, original = false) {
    this.tokens = tokens
    const all = flatten(tokens) as FlatToken[]
    this.byVariable = new Map(all.map((t) => [cssName(t.path) as string, t]))
    this.style.textContent = original && !this.rules.some((r) => r.ahead >= 0) ? '' : (toCss(tokens) as string)

    const uses = new Map<string, { use: Use; variable: string }[]>()
    for (const { path, token } of all) {
      const use = token.$extensions?.[USE] as Use | undefined
      if (use && !original) { const key = ruleKey(use); uses.set(key, [...(uses.get(key) ?? []), { use, variable: cssName(path) as string }]) }
    }
    for (const rule of this.rules) {
      const wanted = rule.source && uses.get(ruleKey(rule.source))
      if (!wanted && !this.edited.has(rule) && rule.ahead < 0) continue
      let next = rule.written
      for (const { use, variable } of wanted ?? []) next = applyUse(next, use, variable) ?? next
      rule.now = next
      rule.rule.style.cssText = rule.original
      const edit = next.findIndex((d, i) => d[1] !== rule.written[i]?.[1])
      const first = edit < 0 || rule.ahead < 0 ? Math.max(edit, rule.ahead) : Math.min(edit, rule.ahead)
      if (first < 0) { this.edited.delete(rule); continue }
      // From the first change on, so what came after it in the file still does.
      for (const [prop, value] of next.slice(first)) rule.rule.style.setProperty(prop, value)
      this.edited.add(rule)
    }
  }

  look(theme: Theme, world?: string | null) {
    this.doc.documentElement.dataset.theme = theme
    if (world !== undefined) { if (world) this.doc.documentElement.dataset.world = world; else delete this.doc.documentElement.dataset.world }
  }

  /** Shows elements as they look with the pointer on them. */
  hover(el: Element | null) {
    this.doc.querySelectorAll(`[${HOVERED}]`).forEach((e) => e.removeAttribute(HOVERED))
    for (let up = el; up; up = up.parentElement) up.setAttribute(HOVERED, '')
  }

  /* ─────────────── Naming and finding ─────────────── */

  /** The class name its author gave it, without what the build added. */
  private ownClass(el: Element): { file: string; name: string } | null {
    for (const c of el.classList) { const prefix = this.prefixes.find(([p]) => c.startsWith(p)); if (prefix) return { file: prefix[1], name: c.slice(prefix[0].length) } }
    return null
  }
  name(el: Element): ElementName {
    const own = this.ownClass(el)
    return nameOf(el, own?.name ?? [...el.classList].find((c) => /^[a-z]+(-[a-z]+)*$/i.test(c))?.replace(/^ds-/, '') ?? null)
  }
  /** What stays the same for this kind of element from one visit to the next. */
  key(el: Element): string {
    const own = this.ownClass(el)
    if (own) return `${own.file}|${own.name}`
    const near = el.parentElement?.closest('[class]')
    const parent = near && this.ownClass(near)
    return `${parent ? `${parent.file}|${parent.name}` : ''} ${el.localName}`.trim()
  }
  /** An element made for this key, preferring the one with the same words. */
  find(touch: Pick<Touch, 'key' | 'label'>): Element | null {
    const all = [...this.doc.body.querySelectorAll('*')].filter((el) => this.key(el) === touch.key && visible(el))
    return all.find((el) => this.name(el).label === touch.label) ?? all[0] ?? null
  }
  trail(el: Element) {
    const out: { el: Element; noun: string }[] = []
    for (let up = el.parentElement; up && up !== this.doc.body; up = up.parentElement) {
      const { noun } = this.name(up)
      if (noun !== 'Box' || this.ownClass(up)) out.unshift({ el: up, noun })
    }
    return out.slice(-5)
  }
  /** What a click at a point means: the thing itself, not the pieces an icon is drawn from. */
  pick(x: number, y: number): Element | null {
    const hit = this.doc.elementFromPoint(x, y)
    if (!hit || hit === this.doc.documentElement) return hit ? this.doc.body : null
    return hit.closest('svg') ?? hit
  }
  ref(el: Element) {
    const known = this.refOf.get(el)
    if (known) return known
    const id = `e${this.refs.size + 1}`
    this.refs.set(id, new WeakRef(el)); this.refOf.set(el, id)
    return id
  }
  byRef(id: string): Element | null {
    const el = this.refs.get(id)?.deref()
    return el?.isConnected ? el : null
  }

  /** What is on the page, in reading order, for Claude to choose from. */
  list(query = '') {
    const wanted = query.trim().toLowerCase()
    const out: { id: string; name: string; inside: string; styled_as?: string; count?: number }[] = []
    const seen = new Map<string, number>()
    for (const el of this.doc.body.querySelectorAll('*')) {
      if (el.closest('svg') !== null && el.localName !== 'svg') continue
      if (!visible(el) || /^(script|style|br|source|track|option)$/.test(el.localName)) continue
      const own = this.ownClass(el)
      const name = this.name(el)
      if (!own && !name.quote && !/^(img|svg|video|button|a)$/.test(el.localName)) continue
      const inside = this.trail(el).slice(-3).map((t) => t.noun).join(' › ')
      if (wanted && !`${name.label} ${inside} ${own?.name ?? ''}`.toLowerCase().includes(wanted)) continue
      // A row of cards needs one entry, not one per card, unless asked for by its words.
      const key = this.key(el)
      const n = (seen.get(key) ?? 0) + 1
      seen.set(key, n)
      if (n > (wanted ? 12 : 3)) continue
      out.push({ id: this.ref(el), name: name.label, inside, ...(own && { styled_as: own.name }) })
    }
    return out.slice(0, 200)
  }

  /* ─────────────── Inspecting ─────────────── */

  private variable(name: string, el: Element) { return this.window.getComputedStyle(el).getPropertyValue(name).trim() }
  /** A CSS length in pixels, as far as it can be known without laying it out. */
  private px(text: string, el: Element): number {
    const name = varIn(text)
    if (name) return this.px(this.variable(name, el), el)
    const [, n, unit] = text.match(/^(-?[\d.]+)([a-z%]*)$/) ?? []
    if (n === undefined) return NaN
    const { innerWidth, innerHeight } = this.window
    const font = (e: Element) => parseFloat(this.window.getComputedStyle(e).fontSize)
    const factor = { '': 1, px: 1, rem: font(this.doc.documentElement), em: font(el), vw: innerWidth / 100, vh: innerHeight / 100, dvh: innerHeight / 100, svh: innerHeight / 100 }[unit]
    return factor === undefined ? NaN : Number(n) * factor
  }
  private kindOf = (el: Element) => (text: string): 'color' | 'length' | 'other' => {
    const value = varIn(text) ? this.variable(varIn(text)!, el) : text
    if (/^(#|rgba?\(|hsla?\(|color|oklch|lab|lch|transparent$|currentcolor$)/i.test(value)) return 'color'
    return /^-?[\d.]+([a-z]*)$/.test(value) ? 'length' : 'other'
  }

  /** The declaration that decides a property for an element, or for the ancestor it is inherited from. */
  private winner(el: Element, longhand: string, inherits: boolean, state: State): Winner | null {
    for (let owner: Element | null = el; owner; owner = inherits ? owner.parentElement : null) {
      const kindOf = this.kindOf(owner)
      const search = (decls: Decl[]) => {
        for (let i = decls.length - 1; i >= 0; i--) {
          const [prop, value] = decls[i]
          const part = partFor(prop, value, longhand, kindOf)
          if (part !== null) return { prop, value, part }
        }
        return null
      }
      const inline = owner.getAttribute('style')
      const own = inline ? search(this.inline(inline)) : null
      const found: Winner | null = own ? { rule: null, el: owner, hover: false, ...own } : null
      const best = found ?? (() => {
        for (const m of matching(owner, this.rules, state)) { const hit = search(m.rule.now); if (hit) return { rule: m.rule, el: owner, hover: m.hover, ...hit } }
        return null
      })()
      if (best && !/^(inherit|unset)$/.test(best.value)) return best
      if (best && !inherits) return null
    }
    return null
  }
  private inline(text: string): Decl[] {
    return text.split(';').map((d): Decl => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim()] }).filter(([p, v]) => p && v)
  }

  private count(selector: string) {
    try { return [...this.doc.querySelectorAll(selector.replace(/:hover\b/g, '').replace(/::?(before|after)\b/g, '') || '*')].filter(visible) } catch { return [] }
  }

  /** Tokens that come out as this one, including itself: changing it changes all of them. */
  private following(path: string, mode: Mode): Set<string> {
    const all = [...this.byVariable].filter(([, t]) => { try { return (resolve(this.tokens, t.path, mode).chain as string[]).includes(path) } catch { return false } })
    return new Set(all.map(([variable]) => variable))
  }
  /** Every element on the page whose look depends on a token. */
  places(path: string, mode: Mode): Element[] {
    const variables = this.following(path, mode)
    const found = new Set<Element>()
    for (const rule of this.rules)
      if (rule.now.some(([prop, value]) => !prop.startsWith('--') && leaves(value).some((l) => variables.has(varIn(l.text) ?? '')))) this.count(rule.selector).forEach((el) => found.add(el))
    this.doc.querySelectorAll('[style*="var("]').forEach((el) => { if ([...variables].some((v) => usesVar(el.getAttribute('style')!, v)) && visible(el)) found.add(el) })
    return [...found]
  }
  /** How many separate declarations in the whole site use a token, pages not on screen included. */
  private uses(path: string, mode: Mode) {
    const variables = this.following(path, mode)
    const count = (decls: Decl[]) => decls.filter(([prop, value]) => !prop.startsWith('--') && leaves(value).some((l) => variables.has(varIn(l.text) ?? ''))).length
    return this.sources.reduce((n, s) => n + s.rules.reduce((m, r) => m + count(r.decls), 0), 0)
      + this.rules.filter((r) => !r.source).reduce((n, r) => n + count(r.now), 0)
      + [...this.doc.querySelectorAll('[style*="var("]')].reduce((n, el) => n + count(this.inline(el.getAttribute('style')!)), 0)
  }

  /** The rule an element would take a new declaration in: its own, and one that would win. */
  private home(el: Element, longhand: string, state: State): LiveRule | null {
    const matches = matching(el, this.rules, state)
    const mine = matches.filter((m) => m.rule.source && m.hover === (state === 'hover') && (state === 'hover' || !m.rule.media))
    const strongest = matches.findIndex((m) => m.rule.now.some(([p, v]) => partFor(p, v, longhand, this.kindOf(el)) !== null))
    const could = mine.filter((m) => strongest < 0 || matches.indexOf(m) <= strongest)
    return could.map((m) => ({ rule: m.rule, n: this.count(m.rule.selector).length })).sort((a, b) => a.n - b.n)[0]?.rule ?? null
  }

  /** A readable, unused name for a style that belongs to one rule. */
  private localPath(rule: LiveRule, id: string) {
    const { file, selector, media } = rule.source!
    const words = (text: string) => human(text).split(' ').map((w, i) => (i ? w[0]?.toUpperCase() + w.slice(1) : w.toLowerCase())).join('')
    const clean = (text: string) => words(text.replace(/[^a-zA-Z0-9]+/g, ' ').trim()) || 'x'
    const steps = file.replace(/(\.module)?\.css$/, '').split('/')
    const base = /^(page|layout|index|styles?)$/i.test(steps.at(-1)!) ? steps.slice(-2).join(' ') : steps.at(-1)!
    const path = `local.${clean(base)}.${clean(selector).slice(0, 40)}${media ? 'Wide' : ''}.${id}`
    let name = path
    for (let n = 2; getToken(this.tokens, name); n++) name = `${path}${n}`
    return name
  }

  private read(spec: Aspect, el: Element, longhand: string): TokenValue | null {
    const computed = this.window.getComputedStyle(el)
    const raw = computed.getPropertyValue(longhand)
    const fontSize = parseFloat(computed.fontSize)
    const round = (n: number, by: number) => Math.round(n * by) / by
    switch (spec.kind) {
      case 'color': return toHex(raw)
      case 'length': return raw === 'none' || raw === 'normal' || raw === 'auto' ? '0px' : `${round(parseFloat(raw) || 0, 100)}px`
      case 'spacing': return raw === 'normal' ? '0em' : `${round(parseFloat(raw) / fontSize, 1000)}em`
      case 'number': return raw === 'normal' ? 1.2 : round(parseFloat(raw) / fontSize, 100)
      case 'weight': return Number(raw) >= 500 ? 600 : 400
      case 'font': return raw.split(',').map((f) => f.trim().replace(/^["']|["']$/g, ''))
      case 'shadow': return raw
    }
  }

  private field(spec: Aspect, el: Element, state: State, mode: Mode, name: ElementName): Field | null {
    const found = spec.longhands.map((l) => this.winner(el, l, Boolean(spec.inherits), state))
    const values = spec.longhands.map((l) => this.read(spec, el, l))
    let use = found.map((_, i) => i)
    if (spec.id.startsWith('border')) {
      // Often only one side has a line; the field is about that side and any set with it.
      const widths = spec.longhands.map((l) => parseFloat(this.window.getComputedStyle(el).getPropertyValue(l.replace(/color$/, 'width'))))
      const first = widths.findIndex((w) => w > 0)
      if (first >= 0) use = use.filter((i) => widths[i] > 0 && found[i]?.rule === found[first]?.rule && found[i]?.prop === found[first]?.prop)
      else if (spec.id === 'borderColor') return null
    }
    const lead = use[0]
    if (use.some((i) => JSON.stringify(values[i]) !== JSON.stringify(values[lead]))) return null
    const value = values[lead]
    if (value === null) return null
    const w = found[lead]
    // Sides that are set in different places can't be one control.
    if (use.some((i) => found[i]?.rule !== w?.rule || found[i]?.prop !== w?.prop || (w && parts(w.value)[w.part as number]?.text !== parts(found[i]!.value)[found[i]!.part as number]?.text))) return null

    // The spots in the declaration, and the style the first one names.
    let spots: Place[] | null = null
    let was = ''
    let token: string | null = null
    if (w && w.part !== 'unset') {
      const px = spec.kind === 'length' ? parseFloat(value as string) : NaN
      const place = (i: number): Place => {
        const p = found[i]!.part as number
        return placeIn(parts(w.value)[p], p, (leaf) => Math.abs(this.px(leaf, w.el) - px) < 0.05)
      }
      spots = [...new Map(use.map((i) => place(i)).map((p) => [p.join(), p])).values()]
      was = at(w.value, spots[0])?.text ?? ''
      token = this.byVariable.get(varIn(was) ?? '')?.path ?? null
      if (token && spec.type !== this.byVariable.get(varIn(was)!)!.type) token = null
    }
    const inherited = Boolean(w && w.el !== el)

    const use_ = (rule: LiveRule, isNew: boolean): Target => ({
      path: this.localPath(rule, spec.id),
      use: { file: rule.source!.file, selector: normalSelector(rule.source!.selector), media: normalMedia(rule.source!.media), prop: isNew ? this.newProp(spec, use) : w!.prop, at: isNew ? null : spots, was: was || (typeof value === 'object' ? '' : String(value)), ...(isNew && spec.also && !parseFloat(value as string) && { also: spec.also }), label: name.label },
    })

    const isLocal = token?.startsWith('local.') ?? false
    const wrongState = state === 'hover' && !w?.hover
    const reach = (rule: LiveRule | null) => (rule ? this.count(rule.selector) : [el])
    const home = this.home(el, spec.longhands[0], state)
    // A rule for every button is not the place for a change to this one, if this one has a rule of its own.
    const narrower = Boolean(home && w?.rule && home !== w.rule && !isLocal && reach(home).length < reach(w.rule).length)
    const direct = !inherited && !wrongState && !narrower
    const sole = Boolean(token) && !isLocal && direct && this.uses(token!, mode) <= 1
    let only: Target | null = null
    let elements: Element[] = [el]
    let note = ''
    if (token && (sole || (isLocal && direct))) { only = { path: token, use: null }; elements = reach(w!.rule) }
    else if (w?.rule?.source && spots && direct) { only = use_(w.rule, false); elements = reach(w.rule) }
    else {
      if (home) { only = use_(home, true); elements = reach(home) }
      else if (w?.rule?.source && inherited && spots && !wrongState) {
        only = isLocal ? { path: token!, use: null } : use_(w.rule, false)
        elements = this.count(w.rule.selector)
        note = `Set on ${this.name(w.el).noun.toLowerCase()}, so it changes everything in it`
      }
    }
    if (only && !note && w?.rule?.media && only.use?.at !== null) note = describeMedia(w.rule.media)

    // A style made for one element can itself follow a shared one.
    const base = isLocal ? (aliasOf(rawValue(getToken(this.tokens, token!), mode)) as string | null) : token
    const everywhere = base && !sole ? { path: base, count: this.places(base, mode).length } : null
    return { ...spec, value, token, set: Boolean(w && w.part !== 'unset'), only, onlyCount: elements.length, everywhere, sole, note, main: true }
  }
  /** A line on one side stays on that side when its color is given a value of its own. */
  private newProp(spec: Aspect, use: number[]) { return use.length === 1 && spec.longhands.length === 4 ? spec.longhands[use[0]] : spec.prop }

  /** Colors inside a gradient, each a field of its own. */
  private gradient(el: Element, state: State, mode: Mode, name: ElementName): Field[] {
    const w = (() => { for (const m of matching(el, this.rules, state)) for (const [prop, value] of [...m.rule.now].reverse()) if (prop === 'background' || prop === 'background-image') return { rule: m.rule, prop, value }; return null })()
    if (!w || !/gradient\(/.test(w.value)) return []
    const spec = aspect('background')
    const found: { place: Place; text: string }[] = []
    parts(w.value).forEach((p, i) => { if (/gradient\(/.test(p.text)) leaves(p.text).forEach((l, j) => { if (this.kindOf(el)(l.text) === 'color') found.push({ place: [i, j], text: l.text }) }) })
    return found.slice(0, 4).flatMap(({ place, text }, i): Field[] => {
      const variable = varIn(text)
      const token = this.byVariable.get(variable ?? '')?.path ?? null
      const value = toHex(this.paint(variable ? this.variable(variable, el) : text))
      if (!value) return []
      const sole = Boolean(token) && this.uses(token!, mode) <= 1
      const isLocal = token?.startsWith('local.') ?? false
      const only: Target | null = sole || isLocal ? { path: token!, use: null } : w.rule.source ? {
        path: this.localPath(w.rule, `gradient${i + 1}`),
        use: { file: w.rule.source.file, selector: normalSelector(w.rule.source.selector), media: normalMedia(w.rule.source.media), prop: w.prop, at: [place], was: text, label: name.label },
      } : null
      const label = found.length === 2 ? ['Fades from', 'Fades to'][i] : `Fade color ${i + 1}`
      return [{ ...spec, id: `gradient${i + 1}`, label, value, token, set: true, only, onlyCount: this.count(w.rule.selector).length, everywhere: token && !sole && !isLocal ? { path: token, count: this.places(token, mode).length } : null, sole, note: '', main: true }]
    })
  }
  /** Any CSS color as the browser would compute it. */
  private paint(text: string) {
    const probe = this.doc.createElement('i')
    probe.style.color = text
    this.doc.body.append(probe)
    const out = this.window.getComputedStyle(probe).color
    probe.remove()
    return out
  }

  /** The solid color behind an element, if there is one. */
  private behind(el: Element): string | null {
    for (let up: Element | null = el; up; up = up.parentElement) {
      const style = this.window.getComputedStyle(up)
      const hex = toHex(style.backgroundColor)
      if (hex && hex.length === 7) return hex
      if (style.backgroundImage !== 'none' || (hex && !hex.endsWith('00'))) return null
    }
    return '#FFFFFF'
  }

  private opens(el: Element): Inspection['opens'] {
    const control = el.closest('[aria-controls], summary, button')
    if (!control) return null
    const menu = control.getAttribute('aria-controls') && this.doc.getElementById(control.getAttribute('aria-controls')!)
    if (menu) return { el: menu, open: visible(menu) }
    if (control.localName === 'summary') { const d = control.parentElement as HTMLDetailsElement; return { el: d, open: d.open } }
    // A pop-up normally sits right after its button, or is the only one in the same small group.
    const dialogs = control.nextElementSibling?.matches('dialog') ? [control.nextElementSibling] : [...(control.closest('article, li')?.querySelectorAll('dialog') ?? [])]
    return dialogs.length === 1 && !dialogs[0].contains(control) ? { el: dialogs[0], open: (dialogs[0] as HTMLDialogElement).open } : null
  }
  toggle({ el, open }: { el: Element; open: boolean }) {
    if (el.localName === 'dialog') { if (open) (el as HTMLDialogElement).close(); else (el as HTMLDialogElement).showModal() }
    else if (el.localName === 'details') (el as HTMLDetailsElement).open = !open
    else {
      el.toggleAttribute('hidden', open)
      this.doc.querySelectorAll(`[aria-controls="${el.id}"]`).forEach((c) => c.setAttribute('aria-expanded', String(!open)))
    }
  }

  mode(el: Element, theme: Theme, size: Size | null): Mode {
    return { theme, size, world: el.closest<HTMLElement>('[data-world]')?.dataset.world ?? null }
  }

  inspect(el: Element, state: State, theme: Theme, size: Size): Inspection {
    const mode = this.mode(el, theme, size)
    const name = this.name(el)
    const computed = this.window.getComputedStyle(el)
    const inline = computed.display === 'inline'
    const flexible = /flex|grid/.test(computed.display)
    const media = /^(img|svg|video|picture|iframe)$/.test(el.localName)
    const get = (id: string) => this.field(aspect(id), el, state, mode, name)
    const pick = (...ids: string[]) => ids.map(get).filter((f): f is Field => f !== null)
    /** One control when the sides agree, more when they don't. */
    const either = (whole: string, ...rest: string[]) => { const f = get(whole); return f ? [f] : pick(...rest) }

    const fields: Field[] = []
    if (!media) fields.push(...pick('color', 'size', 'weight', 'font', 'lineHeight', 'letterSpacing'))
    else if (el.localName === 'svg') fields.push(...pick('color'))
    if (el.localName !== 'svg') {
      const fade = this.gradient(el, state, mode, name)
      fields.push(...(fade.length ? fade : media ? [] : pick('background')))
    }
    if (!inline || media) {
      if (!media) {
        const y = either('paddingY', 'paddingTop', 'paddingBottom')
        const x = either('paddingX', 'paddingLeft', 'paddingRight')
        const all = y.length === 1 && x.length === 1 && y[0].value === x[0].value ? get('padding') : null
        fields.push(...(all ? [all] : [...y, ...x]))
        if (flexible) fields.push(...either('gap', 'gapX', 'gapY'))
      }
      fields.push(...pick('marginTop', 'marginBottom'))
    }
    fields.push(...pick('borderWidth', 'borderColor', 'radius', 'shadow'))
    fields.push(...pick('height', 'width', 'maxWidth').filter((f) => f.set && !/^(auto|none|100%|0)$/.test(this.valueText(el, f, state))))

    const words = media || hasOwnText(el)
    const usable = fields.filter((f) => f.set || f.only || f.everywhere)
    for (const f of usable) f.main = inUse(f, words)

    const text = fields.find((f) => f.id === 'color')
    const back = this.behind(el)
    const size_ = parseFloat(computed.fontSize)
    const large = size_ >= 24 || (size_ >= 18.66 && Number(computed.fontWeight) >= 600)
    return {
      el, name, state, world: mode.world ?? null, fields: usable,
      touch: { key: this.key(el), label: name.label },
      trail: this.trail(el),
      hasHover: matching(el, this.rules, 'hover').some((m) => m.hover && (m.rule.source || m.rule.now.some(([, v]) => v.includes('var(')))),
      opens: this.opens(el),
      contrast: text && back && hasOwnText(el) && (text.value as string).length === 7 ? { ratio: contrast(text.value as string, back), enough: large ? 3 : 4.5 } : null,
    }
  }
  private valueText(el: Element, f: Field, state: State) { return this.winner(el, f.longhands[0], false, state)?.value ?? 'auto' }

  /** The box to outline, in the page's own pixels, or null when it isn't on screen at all. */
  box(el: Element) {
    if (!el.isConnected) return null
    const r = el.getBoundingClientRect()
    return r.width || r.height ? { x: r.x, y: r.y, width: r.width, height: r.height } : null
  }
}

/** Whether a field matters for this element now. */
const inUse = (f: Field, words: boolean) => {
  if (f.token?.startsWith('local.')) return true
  if (f.section === 'Text') return words && f.id !== 'lineHeight' && f.id !== 'letterSpacing'
  if (f.kind === 'color') return f.section !== 'Background' || !/00$/.test(String(f.value).slice(7))
  if (f.kind === 'shadow') return f.value !== 'none' && !/^rgba\(0, 0, 0, 0\) 0px 0px 0px/.test(String(f.value))
  return parseFloat(String(f.value)) !== 0
}

/** "Accent", or "Custom" for a value that isn't one of the site's styles. */
export const styleName = (f: Field, tokens: Tokens, mode: Mode): string => {
  if (!f.token) return f.set ? 'Custom' : 'Not set'
  if (!f.token.startsWith('local.')) return tokenName(f.token)
  const alias = aliasOf(rawValue(getToken(tokens, f.token), mode)) as string | null
  return alias ? tokenName(alias) : 'Custom'
}

export function describeMedia(media: string) {
  const px = (text?: string) => (text ? Math.round(parseFloat(text) * (/rem|em/.test(text) ? 16 : 1)) : null)
  const clean = normalMedia(media)
  const min = px(clean.match(/min-width:([\d.]+[a-z]+)/)?.[1])
  const max = px(clean.match(/max-width:([\d.]+[a-z]+)/)?.[1])
  if (min && max) return `Only on screens ${min} to ${max}px wide`
  if (min) return `Only on screens ${min}px and wider`
  if (max) return `Only on screens up to ${max}px wide`
  return /hover/.test(clean) ? 'Only where there is a pointer' : ''
}
