import path from 'node:path'
import postcss, { type AtRule, type Container, type Rule } from 'postcss'
import { USE, cssName, flatten } from '../../../scripts/lib/tokens.mjs'
import { applyUse, classesIn, normalMedia, normalSelector, usesVar, type Decl, type SourceIndex } from '../css'
import type { FlatToken, Site, Tokens, Use } from '../types'
import { filesAt } from './git'
import { Problem } from './store'

/** The site's own stylesheets. Submodules aren't listed by Git, so shared styles stay out of reach. */
export const cssFiles = (site: Site, commit: string) => filesAt(site, commit, (f) => /\.css$/.test(f) && !/(^|\/)(node_modules|vendor|public)\//.test(f))

const mediaOf = (rule: Rule) => {
  const out: string[] = []
  for (let up = rule.parent as Container | undefined; up && up.type !== 'root'; up = up.parent as Container | undefined)
    if (up.type === 'atrule' && (up as AtRule).name === 'media') out.unshift((up as AtRule).params)
  return normalMedia(out.join(' and '))
}
const plain = (rule: Rule) => rule.parent?.type === 'root' || (rule.parent?.type === 'atrule' && /^(media|layer|supports)$/.test((rule.parent as AtRule).name))

export function indexCss(files: Record<string, string>): SourceIndex {
  return Object.entries(files).map(([file, text]) => {
    const rules: SourceIndex[number]['rules'] = []
    const classes = new Set<string>()
    postcss.parse(text).walkRules((rule) => {
      if (!plain(rule)) return
      classesIn(rule.selector).forEach((c) => classes.add(c))
      rules.push({ selector: normalSelector(rule.selector), media: mediaOf(rule), decls: rule.nodes.flatMap((n) => (n.type === 'decl' ? [[n.prop.toLowerCase(), n.value] as [string, string]] : [])) })
    })
    return { file, module: /\.module\.css$/.test(file), classes: [...classes], rules }
  })
}

/**
 * Points the site's CSS at each `local.*` token that isn't wired up yet.
 * Returns only the files that changed. Edits one value and leaves the rest of
 * the file, comments and spacing included, exactly as it was.
 */
export function wireUp(files: Record<string, string>, tokens: Tokens, paths: string[]): Record<string, string> {
  const wanted = new Set(paths)
  const roots = new Map<string, ReturnType<typeof postcss.parse>>()
  for (const { path: name, token } of flatten(tokens) as FlatToken[]) {
    const use = token.$extensions?.[USE] as Use | undefined
    if (!use || !wanted.has(name)) continue
    const variable = cssName(name) as string
    const text = files[use.file]
    if (text === undefined) throw new Problem(`${use.label}: ${use.file} isn’t in the site any more.`, ['Reset that change, then make it again.'], 422)
    if (usesVar(text, variable)) continue
    const root = roots.get(use.file) ?? postcss.parse(text)
    const rules: Rule[] = []
    root.walkRules((rule) => { if (plain(rule) && normalSelector(rule.selector) === use.selector && mediaOf(rule) === use.media) rules.push(rule) })
    const nodes = rules.flatMap((r) => r.nodes.filter((n) => n.type === 'decl'))
    const next = rules.length ? applyUse(nodes.map((n): Decl => [n.prop.toLowerCase(), n.value]), use, variable) : null
    if (!next) throw new Problem(`${use.label}: its style in ${path.basename(use.file)} has changed since you edited it.`, ['Reset that change, then make it again.'], 422)
    next.forEach(([prop, value], i) => {
      if (i >= nodes.length) rules.at(-1)!.append({ prop, value })
      else if (nodes[i].value !== value) nodes[i].value = value
    })
    roots.set(use.file, root)
  }
  return Object.fromEntries([...roots].map(([file, root]) => [file, root.toString()]))
}
