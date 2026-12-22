import { flushSync } from 'react-dom'
import { flatten } from '../../scripts/lib/tokens.mjs'
import type { Altered } from './changes'
import { Refused } from './client'
import { tokenName } from './names'
import type { State } from './page/cascade'
import { stepsFor, targetOf, type Scope } from './page/edit'
import { styleName, type Field, type Inspection, type PageView } from './page/view'
import type { By, FlatToken, Mode, Site, SitePage, Size, Theme, Tokens, TokenValue, Ui } from './types'

/** What the window lets Claude see and do. The same things a person can, short of pushing. */
export type Window = {
  ui: Ui
  site: Site | null
  sites: Site[]
  pages: SitePage[]
  view: PageView | null
  /** Why the page can't be shown, if it can't. */
  problem: string | null
  tokens: Tokens | null
  mode: Mode
  found: Inspection | null
  altered: Altered[]
  go: (patch: Partial<Ui>) => void
  select: (el: Element | null, state?: State) => void
  edit: (field: Field, value: TokenValue, how: { scope: Scope; sizeOnly: boolean; by: By }) => void
  reset: (paths: string[], by: By) => void
  undo: () => void
  save: () => Promise<unknown>
  review: (paths: string[]) => void
}
type Args = Record<string, any>

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

export async function perform(now: () => Window, action: string, a: Args): Promise<unknown> {
  const page = async () => {
    for (let i = 0; i < 200; i++) {
      const { view, problem } = now()
      if (problem) throw new Refused(problem)
      if (view && now().tokens) return view
      await wait(100)
    }
    throw new Refused('The page is still loading. Try again in a moment.')
  }

  const describe = () => {
    const { found, view, tokens, mode } = now()
    if (!found || !view || !tokens) return null
    const scales: Record<string, Record<string, unknown>> = {}
    const properties = found.fields.map((f) => {
      if (f.scale || f.kind === 'font') {
        const name = f.scale ?? 'font'
        scales[name] ??= Object.fromEntries(stepsFor(tokens, f, mode).map((s) => [`{${s.path}}`, s.value]))
      }
      return {
        property: f.id, label: `${f.section}: ${f.label}`, value: f.value, style: styleName(f, tokens, mode), ...(f.scale && { scale: f.scale }), ...(!f.main && { in_use: false }),
        this_only: f.only ? { changes: f.onlyCount, ...(f.note && { note: f.note }) } : 'not possible',
        ...(f.everywhere && { everywhere: { style: f.everywhere.path, places_on_this_page: f.everywhere.count } }),
      }
    })
    return {
      id: view.ref(found.el), name: found.name.label, inside: found.trail.map((t) => t.noun).join(' › '), shown_as: found.state === 'hover' ? 'pointed at' : 'normal', has_pointed_at_look: found.hasHover,
      ...(found.contrast && { text_contrast: { ratio: Number(found.contrast.ratio.toFixed(1)), at_least: found.contrast.enough } }),
      properties, scales,
    }
  }
  const changes = () => now().altered.map((e) => ({
    element: e.label, page: e.page, ...(e.waiting && { status: 'pushed, waiting to be merged' }),
    changes: e.items.map((i) => ({ path: i.path, what: `${i.what}${i.when && `, ${i.when}`}${i.shared ? ', everywhere it is used' : ''}`, before: i.before.text, after: i.after.text, ...(i.also.length && { also: i.also.map((r) => `${r.when}: ${r.before.text} → ${r.after.text}`) }) })),
  }))
  const known = (paths: string[]) => {
    const all = new Set(now().altered.filter((e) => !e.waiting).flatMap((e) => e.items.map((i) => i.path)))
    const wrong = paths.filter((p) => !all.has(p))
    if (!paths.length || wrong.length) throw new Refused(wrong.length ? `Not in the list of changes: ${wrong.join(', ')}` : 'Say which changes, by path.', ['list_changes shows them.'])
    return paths
  }

  switch (action) {
    case 'state': {
      const { ui, site, sites, pages, problem } = now()
      return {
        site: site && { id: site.id, name: site.name }, page: ui.page, size: ui.size, theme: ui.theme, ...(problem && { problem }),
        sites: sites.map(({ id, name }) => ({ id, name })), main_pages: pages.filter((p) => p.main).map(({ path, title }) => ({ path, title })), other_pages: pages.filter((p) => !p.main).length,
        selected: now().found?.name.label ?? null, changes: changes(),
      }
    }
    case 'open': {
      const patch: Partial<Ui> = {}
      if (a.site) { if (!now().sites.some((s) => s.id === a.site)) throw new Refused(`There is no site ${a.site}.`); patch.siteId = a.site }
      if (a.page) patch.page = a.page
      if (a.size) patch.size = a.size as Size
      if (a.theme) patch.theme = a.theme as Theme
      flushSync(() => now().go(patch))
      await page()
      return { page: now().ui.page, size: now().ui.size, theme: now().ui.theme, elements: (await page()).list() }
    }
    case 'list': return (await page()).list(a.find)
    case 'select': {
      const view = await page()
      const el = a.id ? view.byRef(a.id) : a.find ? view.byRef(view.list(a.find)[0]?.id ?? '') : null
      if (!el) throw new Refused(a.id ? `${a.id} isn’t on this page any more.` : `Nothing on this page matches “${a.find}”.`, ['list_elements shows what is there.'])
      flushSync(() => now().select(el, a.pointed_at ? 'hover' : 'normal'))
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
      return describe()
    }
    case 'deselect': flushSync(() => now().select(null)); return { selected: null }
    case 'set': {
      await page()
      const { found, tokens, mode } = now()
      if (!found || !tokens) throw new Refused('Nothing is selected.', ['Use select_element first.'])
      const field = found.fields.find((f) => f.id === a.property)
      if (!field) throw new Refused(`${found.name.label} has no ${a.property} to change.`, [`It has: ${found.fields.map((f) => f.id).join(', ')}`])
      let value = a.value as TokenValue
      const alias = typeof value === 'string' && value.match(/^\{([\w.]+)\}$/)?.[1]
      if (alias && (flatten(tokens) as FlatToken[]).find((t) => t.path === alias)?.type !== field.type) throw new Refused(`${value} isn’t a ${field.type} style on this site.`)
      if (!alias) {
        if (field.kind === 'font' || field.kind === 'shadow') throw new Refused(`Point ${a.property} at one of the site’s own, like {${stepsFor(tokens, field, mode)[0]?.path}}.`)
        if ((field.kind === 'number' || field.kind === 'weight') && !Number.isNaN(Number(value))) value = Number(value)
        if (field.kind === 'length' && !Number.isNaN(Number(value))) value = `${value}px`
        if (field.kind === 'color') value = String(value).toUpperCase()
      }
      const scope: Scope = a.everywhere ? 'everywhere' : 'only'
      const target = targetOf(field, scope)
      flushSync(() => now().edit(field, value, { scope, sizeOnly: Boolean(a.this_size_only) && now().ui.size !== 'desktop', by: 'claude' }))
      await now().save()
      const after = now().found?.fields.find((f) => f.id === a.property)
      return {
        element: found.name.label, property: a.property, value: after?.value, style: after && styleName(after, now().tokens!, mode),
        reach: target && !target.path.startsWith('local.') ? `Everywhere on the site that uses “${tokenName(target.path)}”, ${field.everywhere?.count ?? field.onlyCount} of them on this page`
          : `${field.onlyCount > 1 ? `The ${field.onlyCount} on this page that are written as one` : 'Only this element'}, on every page that has ${field.onlyCount > 1 ? 'them' : 'it'}`,
        ...(now().found?.contrast && a.property === 'color' && { text_contrast: { ratio: Number(now().found!.contrast!.ratio.toFixed(1)), at_least: now().found!.contrast!.enough } }),
      }
    }
    case 'changes': return changes()
    case 'reset': { const paths = known(a.paths ?? []); flushSync(() => now().reset(paths, 'claude')); await now().save(); return changes() }
    case 'undo': flushSync(() => now().undo()); await now().save(); return changes()
    case 'review': { const paths = known(a.paths ?? []); await now().save(); flushSync(() => now().review(paths)); return { status: 'Open in Style Studio for the person to look over. Nothing is pushed until they click Push.', paths } }
    default: throw new Refused(`Style Studio’s window doesn’t know how to ${action}. It may be an older version.`)
  }
}

