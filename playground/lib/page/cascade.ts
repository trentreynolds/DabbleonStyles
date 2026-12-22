import { classesIn, declarations, leaves, modulePrefixes, normalMedia, normalSelector, ruleKey, splitTop, usesVar, varIn, type Decl, type RuleSource, type SourceIndex } from '../css'

/** Whether an element is looked at as it normally is, or as it looks with the pointer on it. */
export type State = 'normal' | 'hover'
/** Marks the elements being shown as if pointed at. */
export const HOVERED = 'data-studio-hovered'
export type LiveRule = {
  rule: CSSStyleRule
  selector: string
  media: string
  /** Later beats earlier; styles outside any @layer beat all of them. */
  layer: number
  order: number
  /** As the site sent it, before any edit was drawn. */
  original: string
  source: RuleSource | null
  /** What the rule says in the site's repo, or what the site sent when it isn't from there. */
  written: Decl[]
  /** The same with the draft's edits in it. */
  now: Decl[]
  /** First declaration the repo has and the live site doesn't yet: merged, but still being built. */
  ahead: number
}

/** Every style rule on the page in effect order, each matched to where it is written in the site's repo. */
export function readRules(doc: Document, sources: SourceIndex): { rules: LiveRule[]; prefixes: [string, string][] } {
  const out: LiveRule[] = []
  const layers = new Map<string, number>()
  const layer = (name: string) => { if (!layers.has(name)) layers.set(name, layers.size); return layers.get(name)! }
  const walk = (rules: CSSRuleList, media: string[], inLayer: string) => {
    for (const rule of rules) {
      const kind = rule.constructor.name
      if (kind === 'CSSStyleRule') {
        const r = rule as CSSStyleRule
        const decls = declarations(r.style.cssText)
        out.push({ rule: r, selector: r.selectorText, media: media.join(' and '), layer: inLayer ? layer(inLayer) : Infinity, order: out.length, original: r.style.cssText, source: null, written: decls, now: decls, ahead: -1 })
        // Lets the hovered look be shown without a pointer. Changed in place, so it wins exactly when :hover would.
        if (/:hover\b/.test(r.selectorText)) r.selectorText = `${r.selectorText}, ${r.selectorText.replace(/:hover\b/g, `[${HOVERED}]`)}`
      } else if (kind === 'CSSMediaRule') walk((rule as CSSMediaRule).cssRules, [...media, (rule as CSSMediaRule).media.mediaText], inLayer)
      else if (kind === 'CSSLayerStatementRule') (rule as unknown as { nameList: string[] }).nameList.forEach((n) => layer(inLayer ? `${inLayer}.${n}` : n))
      else if (kind === 'CSSLayerBlockRule') { const n = (rule as unknown as { name: string }).name; const full = inLayer ? `${inLayer}.${n}` : n; layer(full); walk((rule as CSSGroupingRule).cssRules, media, full) }
      else if (kind === 'CSSSupportsRule') walk((rule as CSSGroupingRule).cssRules, media, inLayer)
    }
  }
  for (const sheet of doc.styleSheets) {
    if ((sheet.ownerNode as Element | null)?.hasAttribute('data-studio')) continue
    try { walk(sheet.cssRules, [], '') } catch { /* a stylesheet from elsewhere that can't be read */ }
  }

  const prefixes = [...modulePrefixes(out.flatMap((r) => classesIn(r.selector)), sources)]
  const written = new Map<string, Decl[]>()
  for (const { file, rules } of sources) for (const r of rules) { const key = ruleKey({ file, ...r }); written.set(key, [...(written.get(key) ?? []), ...r.decls]) }
  const shared = sources.filter((s) => !s.module)
  for (const r of out) {
    const media = normalMedia(r.media)
    const prefix = prefixes.find(([p]) => classesIn(r.selector).some((c) => c.startsWith(p)))
    const at = prefix
      ? [{ file: prefix[1], media, selector: normalSelector(r.selector.replaceAll(`.${prefix[0]}`, '.')) }]
      : classesIn(r.selector).length ? shared.map((s) => ({ file: s.file, media, selector: normalSelector(r.selector) })) : []
    const source = at.find((s) => written.has(ruleKey(s)))
    if (!source) continue
    r.source = source
    r.written = r.now = written.get(ruleKey(source))!
    r.ahead = r.written.findIndex(([, value]) => leaves(value).some((l) => varIn(l.text)?.startsWith('--local-') && !usesVar(r.original, varIn(l.text)!)))
  }
  return { rules: out, prefixes }
}

/** How strongly a selector binds, as one comparable number. */
export function specificity(selector: string): number {
  let [ids, classes, tags] = [0, 0, 0]
  let i = 0
  const inside = () => { let depth = 0; const from = i; do { if (selector[i] === '(') depth++; if (selector[i] === ')') depth--; i++ } while (depth && i < selector.length); return selector.slice(from + 1, i - 1) }
  while (i < selector.length) {
    const rest = selector.slice(i)
    const token = rest.match(/^(#(?:\\.|[\w-])+|\.(?:\\.|[\w-])+|\[[^\]]*\]|::?[\w-]+|[a-zA-Z][\w-]*|\*|[\s>+~]+|.)/)![0]
    i += token.length
    if (token[0] === '#') ids++
    else if (token[0] === '.' || token[0] === '[') classes++
    else if (token[0] === ':') {
      const args = selector[i] === '(' ? inside() : ''
      if (/^:(is|not|has)$/.test(token)) {
        const most = Math.max(0, ...splitTop(args, /,/).map(specificity))
        ids += Math.floor(most / 1e6); classes += Math.floor((most % 1e6) / 1e3); tags += most % 1e3
      } else if (token.startsWith('::') || /^:(before|after)$/.test(token)) tags++
      else if (token !== ':where') classes++
    } else if (/^[a-zA-Z]/.test(token)) tags++
  }
  return ids * 1e6 + classes * 1e3 + tags
}

const SKIP = /:(active|focus|focus-visible|focus-within|visited)\b|::?(before|after|placeholder|marker|selection|backdrop|first-l\w+)\b|::/

export type Match = { rule: LiveRule; weight: number; hover: boolean }

/** The rules that apply to an element, strongest first. */
export function matching(el: Element, rules: LiveRule[], state: State): Match[] {
  const view = el.ownerDocument.defaultView!
  const seen = new Map<string, boolean>()
  const applies = (media: string) => { if (!media) return true; if (!seen.has(media)) seen.set(media, view.matchMedia(media).matches); return seen.get(media)! }
  const out: Match[] = []
  for (const rule of rules) {
    if (!applies(rule.media)) continue
    let best = -1
    let hover = false
    for (const selector of splitTop(rule.selector, /,/)) {
      if (SKIP.test(selector)) continue
      const isHover = /:hover\b/.test(selector)
      if (isHover && state !== 'hover') continue
      let hit = false
      try { hit = el.matches(isHover ? selector.replace(/:hover\b/g, '') || '*' : selector) } catch { /* not a selector this browser knows */ }
      if (hit) { const weight = specificity(selector); if (weight >= best) { best = weight; hover = isHover } }
    }
    if (best >= 0) out.push({ rule, weight: best, hover })
  }
  return out.sort((a, b) => b.rule.layer - a.rule.layer || b.weight - a.weight || b.rule.order - a.rule.order)
}
