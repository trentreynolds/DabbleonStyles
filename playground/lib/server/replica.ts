import type { Site, SitePage } from '../types'
import { Problem } from './store'

/*
 * A copy of one of the site's live pages, for the preview. It is the page's
 * HTML and CSS with every script taken out, so nothing on it can run, send a
 * form or count as a visit, and editing it can't reach the real site.
 */

const TIMEOUT = 20_000

async function get(url: string, accept: string) {
  let response: Response
  try { response = await fetch(url, { headers: { accept, 'user-agent': 'StyleStudio' }, signal: AbortSignal.timeout(TIMEOUT) }) }
  catch { throw new Problem(`Couldn’t reach ${new URL(url).host}.`, ['Check that you’re online and that the site’s address is right in Sites.'], 502) }
  if (!response.ok) throw new Problem(`${new URL(url).host} answered ${response.status} for ${new URL(url).pathname}.`, [], 502)
  return response
}

const addressOf = (site: Site, path = '/') => {
  if (!site.url) throw new Problem(`${site.name} has no live address yet.`, ['Add one in Sites to see its pages here.'])
  const home = new URL(site.url)
  const url = new URL(path, home)
  if (url.origin !== home.origin) throw new Problem('That page isn’t on this site.')
  return url
}

// Built files have a new name each time they change, so one copy is enough.
const sheets = new Map<string, Promise<string>>()
const sheet = (url: string) => {
  const known = sheets.get(url)
  if (known) return known
  const loading = get(url, 'text/css').then(async (r) => absoluteUrls(await r.text(), r.url))
  sheets.set(url, loading)
  loading.catch(() => sheets.delete(url))
  if (sheets.size > 200) sheets.delete(sheets.keys().next().value!)
  return loading
}

const absolute = (value: string, base: string) => {
  if (!value || /^(#|data:|blob:|mailto:|tel:|javascript:)/i.test(value)) return value
  try { return new URL(value, base).href } catch { return value }
}
const absoluteUrls = (css: string, base: string) =>
  css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (_, quote, url) => `url(${quote}${absolute(url, base)}${quote})`)
const decode = (text: string) => text.replace(/&amp;/g, '&')

export async function replica(site: Site, path: string): Promise<string> {
  const response = await get(addressOf(site, path).href, 'text/html')
  if (!/text\/html/.test(response.headers.get('content-type') ?? '')) throw new Problem('That address isn’t a page.', [], 415)
  const base = response.url
  let html = (await response.text())
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<link\b[^>]*\brel=["']?(?:preload|modulepreload|prefetch|preconnect|dns-prefetch)\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*\bhttp-equiv=[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')

  // Stylesheets go inside the page, where their rules can be read and changed.
  const links = [...html.matchAll(/<link\b[^>]*\brel=["']?stylesheet\b[^>]*>/gi)].map((m) => m[0])
  const styles = await Promise.all(links.map((tag) => sheet(absolute(decode(tag.match(/\bhref=["']([^"']+)["']/i)?.[1] ?? ''), base))))
  links.forEach((tag, i) => { html = html.replace(tag, () => `<style>${styles[i].replace(/<\/(?=style)/gi, '<\\/')}</style>`) })

  return html
    .replace(/(\s(?:src|poster)=)"([^"]*)"/gi, (_, name, url) => `${name}"${absolute(decode(url), base).replace(/&/g, '&amp;')}"`)
    .replace(/(\s(?:srcset|imagesrcset)=)"([^"]*)"/gi, (_, name, list) => `${name}"${decode(list).split(/,\s+/).map((part) => { const [url, ...size] = part.trim().split(/\s+/); return [absolute(url, base), ...size].join(' ') }).join(', ').replace(/&/g, '&amp;')}"`)
    .replace(/(<link\b[^>]*\shref=)"([^"]*)"/gi, (_, name, url) => `${name}"${absolute(decode(url), base)}"`)
}

/** Nothing in the copy may run or send anything; only looks are let through. */
export const REPLICA_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; img-src * data: blob:; media-src *; font-src * data:; style-src * 'unsafe-inline'; frame-src https:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'",
}

const words = (path: string) => { const last = decodeURIComponent(path.split('/').filter(Boolean).at(-1) ?? ''); return last ? last[0].toUpperCase() + last.slice(1).replace(/-/g, ' ') : 'Home' }

/** The pages the home page links to first, then whatever else is in the sitemap. */
export async function sitePages(site: Site): Promise<SitePage[]> {
  const home = addressOf(site)
  const html = await (await get(home.href, 'text/html')).text()
  const found = new Map<string, SitePage>([['/', { path: '/', title: 'Home', main: true }]])
  const add = (href: string, title: string, main: boolean) => {
    let url: URL
    try { url = new URL(decode(href), home) } catch { return }
    if (url.host.replace(/^www\./, '') !== home.host.replace(/^www\./, '') || /\.[a-z0-9]{2,4}$/i.test(url.pathname)) return
    const path = url.pathname.replace(/(.)\/$/, '$1')
    if (!found.has(path)) found.set(path, { path, title: title || words(path), main })
  }
  for (const [, href, inside] of html.matchAll(/<a\b[^>]*\shref="([^"#]+)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const text = decode(inside.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
    add(href, text.length <= 28 ? text : '', true)
  }
  try {
    const map = await (await get(new URL('/sitemap.xml', home).href, 'application/xml')).text()
    for (const [, href] of [...map.matchAll(/<loc>\s*([^<\s]+)/g)].slice(0, 400)) add(href, '', false)
  } catch { /* a site doesn't have to have one */ }
  return [...found.values()]
}
