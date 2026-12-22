/*
 * Small pieces of CSS reading shared by the page view and the push. The browser
 * hands back minified, renamed CSS and the repo holds the original, so both
 * sides describe rules and values in the same normal form.
 */

export type Range = { start: number; end: number }
export type Leaf = Range & { text: string }
/** A declaration, as written: property and value. */
export type Decl = [prop: string, value: string]

/** Splits at a separator, ignoring any inside parentheses, brackets or quotes. */
export function splitTop(text: string, separator: RegExp): string[] {
  const out: string[] = []
  let depth = 0
  let quote = ''
  let from = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quote) { if (c === quote) quote = '' }
    else if (c === '"' || c === "'") quote = c
    else if (c === '(' || c === '[') depth++
    else if (c === ')' || c === ']') depth--
    else if (!depth && separator.test(c)) { out.push(text.slice(from, i)); from = i + 1 }
  }
  out.push(text.slice(from))
  return out.map((s) => s.trim()).filter(Boolean)
}

/** "a: b; c: d" → [["a", "b"], ["c", "d"]], as written, shorthands included. */
export const declarations = (text: string): Decl[] =>
  splitTop(text, /;/).map((d) => { const at = d.indexOf(':'); return [d.slice(0, at).trim().toLowerCase(), d.slice(at + 1).replace(/\s*!important\s*$/, '').trim()] })

/**
 * The single values inside a declaration. var() stays whole; other functions
 * are opened, so "max(var(--a), 13px)" has two and a gradient has its colors.
 */
export function leaves(value: string): Leaf[] {
  const out: Leaf[] = []
  let i = 0
  while (i < value.length) {
    if (/[\s,()/]/.test(value[i])) { i++; continue }
    const start = i
    while (i < value.length && !/[\s,()/]/.test(value[i])) i++
    if (value[i] === '(' && /^(var|rgba?|hsla?|url|color|oklch|lab|lch|oklab)$/i.test(value.slice(start, i))) {
      let depth = 0
      do { if (value[i] === '(') depth++; if (value[i] === ')') depth--; i++ } while (depth && i < value.length)
    } else if (value[i] === '(') { i++; continue }
    out.push({ text: value.slice(start, i), start, end: i })
  }
  return out
}

export const varIn = (leaf: string) => leaf.match(/^var\(\s*(--[\w-]+)/)?.[1] ?? null

/** The top-level parts of a value: "1px solid red" has three, a gradient is one. */
export function parts(value: string): Leaf[] {
  const out: Leaf[] = []
  let i = 0
  while (i < value.length) {
    if (/[\s,/]/.test(value[i])) { i++; continue }
    const start = i
    let depth = 0
    while (i < value.length && (depth || !/[\s,/]/.test(value[i]))) { if (value[i] === '(') depth++; if (value[i] === ')') depth--; i++ }
    out.push({ text: value.slice(start, i), start, end: i })
  }
  return out
}

/**
 * A spot inside a value: which top-level part, and which leaf of it, or null
 * for the whole part. Replacing one spot never moves the others.
 */
export type Place = [part: number, leaf: number | null]
export function at(value: string, [part, leaf]: Place): Leaf | null {
  const whole = parts(value)[part]
  if (!whole || leaf === null) return whole ?? null
  const inner = leaves(whole.text)[leaf]
  return inner ? { text: inner.text, start: whole.start + inner.start, end: whole.start + inner.end } : null
}

/** The one place a `local.*` token is used, kept in the token so it travels with it. */
export type Use = {
  file: string
  selector: string
  media: string
  prop: string
  /** Where in the declaration. Null when the rule has no such declaration, so it gets one. */
  at: Place[] | null
  /** What the CSS says there, so a push can tell if someone has changed it since. For a new declaration, what it takes the place of. */
  was: string
  /** Other declarations a new one needs, such as a border's style. */
  also?: Decl[]
  label: string
}
export const usesVar = (value: string, variable: string) => new RegExp(`var\\(\\s*${variable}\\s*[,)]`).test(value)

/** A rule's declarations with a token wired in. Null if the CSS isn't what it was when the edit was made. */
export function applyUse(decls: Decl[], use: Use, variable: string): Decl[] | null {
  if (decls.some(([, value]) => usesVar(value, variable))) return decls
  if (!use.at) return [...decls, ...(use.also ?? []), [use.prop, `var(${variable})`]]
  let index = -1
  decls.forEach(([prop], i) => { if (prop === use.prop) index = i })
  if (index < 0) return null
  let value = decls[index][1]
  for (const place of use.at) {
    const spot = at(value, place)
    if (spot?.text !== use.was) return null
    value = value.slice(0, spot.start) + `var(${variable})` + value.slice(spot.end)
  }
  return decls.map((d, i) => (i === index ? [d[0], value] : d))
}

/** One spelling for a selector, whoever wrote it. */
export const normalSelector = (selector: string) =>
  splitTop(selector, /,/).map((s) => s.replace(/\s+/g, ' ').replace(/\s*([>+~,])\s*/g, '$1').replace(/::(?=before|after|first-)/g, ':').replace(/(\[[^\]=]+=)["']?([^"'\]]*)["']?\]/g, '$1$2]').trim()).join(',')

/** One spelling for a media query; range syntax becomes min and max. */
export const normalMedia = (media: string) =>
  media.toLowerCase().replace(/\s+/g, ' ').replace(/\(\s*width\s*>=\s*([^)]+)\)/g, '(min-width:$1)').replace(/\(\s*width\s*<=\s*([^)]+)\)/g, '(max-width:$1)')
    .replace(/\s*:\s*/g, ':').replace(/([:(])\./g, '$10.').trim()

export const classesIn = (selector: string) => [...selector.matchAll(/\.((?:\\.|[\w-])+)/g)].map((m) => m[1])

/** Where in the repo a rule is written. */
export type RuleSource = { file: string; selector: string; media: string }
export const ruleKey = (r: RuleSource) => `${r.file}|${r.media}|${r.selector}`

/** The site's stylesheets as the page view needs them. */
export type SourceIndex = { file: string; module: boolean; classes: string[]; rules: { selector: string; media: string; decls: Decl[] }[] }[]

/**
 * CSS Modules rename ".hero" to something like ".mdpVJq_hero". Works out which
 * file each prefix stands for by finding the file that has all of its names.
 */
export function modulePrefixes(live: Iterable<string>, sources: SourceIndex): Map<string, string> {
  const modules = sources.filter((s) => s.module).map((s) => ({ file: s.file, classes: new Set(s.classes) }))
  const groups = new Map<string, Map<string, Set<string>>>() // prefix → file → names
  const total = new Map<string, Set<string>>()
  for (const name of new Set(live))
    for (const { file, classes } of modules)
      // From 1, because a name that would start with a digit gets a "_" in front.
      for (let at = name.indexOf('_', 1); at > 0; at = name.indexOf('_', at + 1)) {
        const [prefix, local] = [name.slice(0, at + 1), name.slice(at + 1)]
        if (!classes.has(local)) continue
        if (!groups.has(prefix)) groups.set(prefix, new Map())
        const files = groups.get(prefix)!
        files.set(file, (files.get(file) ?? new Set()).add(local))
        total.set(prefix, (total.get(prefix) ?? new Set()).add(local))
      }
  const out = new Map<string, string>()
  for (const [prefix, files] of groups) {
    const everything = total.get(prefix)!.size
    const fits = [...files].filter(([, names]) => names.size === everything)
      .map(([file]) => ({ file, extra: modules.find((m) => m.file === file)!.classes.size - everything })).sort((a, b) => a.extra - b.extra)
    // Two files that fit equally well could be either, so neither is used.
    if (fits.length && (fits.length === 1 || fits[0].extra < fits[1].extra)) out.set(prefix, fits[0].file)
  }
  return out
}
