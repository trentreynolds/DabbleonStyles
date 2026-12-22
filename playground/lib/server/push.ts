import { changedPaths, changesBetween, conflicts, elementName, elementOf, merge } from '../../../scripts/lib/elements.mjs'
import { USE, getToken, serialize, validate } from '../../../scripts/lib/tokens.mjs'
import { describeChanges, itemFor } from '../changes'
import { diffFile } from '../diff'
import type { Change, Conflict, PushPlan, PushRecord, PushRequest, Site, SiteMeta, Token, Tokens, Use } from '../types'
import { cssFiles, wireUp } from './css'
import { commitAndPush, extendPullRequest, metaPath, openPullRequest, pullRequestState, readSite } from './git'
import { Problem, addPush, baseOf, listPushes, newId, openExperiment, settlePushes, siteById, versionForPush } from './store'

/** What a push changed, in words: element names, or the element itself for a single one. */
const elementsIn = (paths: string[], tokens: Tokens) => [...new Set(paths.map((p) => (getToken(tokens, p)?.$extensions?.[USE] as Use | undefined)?.label ?? (elementName(elementOf(p)) as string)))]
const list = (names: string[]) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

const headline = (names: string[]) => (names.length > 3 ? `Restyle ${names.length} elements` : `Restyle ${list(names) || 'the site'}`)

const unsettled = (site: Site) => listPushes().filter((p) => p.siteId === site.id && p.prUrl && !p.done)

/** The last pull request made here, if nobody has merged or closed it yet. */
async function waitingPullRequest(site: Site) {
  const last = site.push === 'pr' ? unsettled(site).at(-1) : undefined
  return last && (await pullRequestState(site, last.prUrl!)) === 'OPEN' ? { branch: last.branch, url: last.prUrl! } : null
}
/** Catches up with pull requests that were merged or closed on GitHub since last time. */
export async function checkPullRequests(site: Site) {
  const urls = [...new Set(unsettled(site).map((p) => p.prUrl!))]
  const done: Record<string, 'MERGED' | 'CLOSED'> = {}
  await Promise.all(urls.map(async (url) => { const state = await pullRequestState(site, url); if (state !== 'OPEN') done[url] = state }))
  if (Object.keys(done).length) settlePushes(done)
}

/** Works out exactly what a push would write, without writing anything. */
export async function planPush(request: PushRequest) {
  const site = siteById(request.siteId)
  // A second push before the first is merged joins the same pull request. Two
  // open ones would edit the same files and get in each other's way.
  const waiting = await waitingPullRequest(site)
  const [state, experiment] = [await readSite(site, waiting?.branch), openExperiment(request.experimentId)]
  const mine = experiment.tokens
  const paths = request.paths.filter((p) => getToken(mine, p))
  const next = merge(state.tokens, mine, paths, request.choices) as Tokens
  const written = changedPaths(state.tokens, next) as string[]
  const text = serialize(next)
  // Edits to single elements also change the one line of CSS that uses them.
  const local = written.filter((p) => getToken(next, p)?.$extensions?.[USE])
  const css = local.length ? await cssFiles(site, state.commit) : {}
  const wired = wireUp(css, next, local)
  // Only what someone else did: the site also moves when an earlier push of ours lands.
  const [base, ours] = [baseOf(experiment.id), listPushes().filter((p) => p.siteId === site.id)]
  const theirs = new Set(base ? (changesBetween(base, state.tokens) as Change[]).filter((c) => !ours.some((p) => p.sent && JSON.stringify(p.sent[c.path]) === JSON.stringify(c.after))).map((c) => c.path) : [])
  const moved = Object.fromEntries((changesBetween(state.tokens, mine) as Change[]).filter((c) => paths.includes(c.path) && theirs.has(c.path)).map((c) => [c.path, itemFor(c, state.tokens, mine)]))
  const names = elementsIn(paths.filter((p) => written.includes(p)), next)
  const plan: PushPlan = {
    commit: state.commit,
    joins: waiting?.url ?? null,
    conflicts: conflicts(state.tokens, mine, paths) as Conflict[],
    moved,
    problems: validate(next) as string[],
    written,
    diffs: written.length ? [...Object.entries(wired).map(([file, after]) => diffFile(file, css[file], after)), diffFile(site.tokensPath, state.text, text)] : [],
    message: `${headline(names)}\n\n${describeChanges(state.tokens, next, experiment.touched ?? {})}`,
    tokens: next,
  }
  return { plan, site, state, text, experiment, wired, waiting, names }
}

/**
 * The real push. Only the app's own Push button leads here; the MCP server has
 * no route to it. `expected` is the site commit the person reviewed.
 */
export async function executePush(request: PushRequest, expected: string): Promise<PushRecord> {
  const { plan, site, state, text, experiment, wired, waiting, names } = await planPush(request)
  if (state.commit !== expected) throw new Problem(`${site.name} changed since you reviewed this. Look it over again, then push.`, [], 409)
  if (plan.problems.length) throw new Problem('The result has problems, so nothing was pushed.', plan.problems, 422)
  if (!plan.diffs.length) throw new Problem(`${site.name} already has these values, so there is nothing to push.`)
  const open = plan.conflicts.filter((c) => !c.missing && !request.choices[c.path])
  if (open.length) throw new Problem('Choose what to do with each difference first.', open.map((c) => c.path), 422)

  const version = versionForPush(experiment.id, `Pushed to ${site.name}`)
  const id = newId('push')
  const at = new Date().toISOString()
  const origin = { experiment: experiment.name, experimentId: experiment.id, version, at, push: id }
  const entry = { id, at, experiment: experiment.name, experimentId: experiment.id, version, elements: elementsIn(plan.written, plan.tokens), basedOn: state.commit }
  const meta: SiteMeta = {
    tokens: { ...state.meta.tokens, ...Object.fromEntries(plan.written.map((p) => [p, origin])) },
    pushes: [...state.meta.pushes, entry],
  }

  // The commit can't contain its own hash, so it carries the push id instead:
  // `git log --grep <id>` finds it from tokens.meta.json.
  const title = headline(names)
  const body = plan.message.split('\n').slice(2).join('\n')
  const branch = waiting?.branch ?? `style-studio/${id}`
  const files = { ...wired, [site.tokensPath]: text, [metaPath(site)]: `${JSON.stringify(meta, null, 2)}\n` }
  const commit = await commitAndPush(site, state.commit, files, `${title}\n\n${body}\n\nStyle-Studio-Push: ${id}`, branch)

  let prUrl: string | null = waiting?.url ?? null
  let prError: string | null = null
  if (site.push === 'pr') {
    try {
      if (waiting) {
        const before = listPushes().filter((p) => p.branch === branch).flatMap((p) => p.elements)
        await extendPullRequest(site, waiting.url, headline([...new Set([...before, ...names])]), `${title}:\n\n${body}`)
      } else prUrl = await openPullRequest(site, branch, title, `Pushed from Style Studio: ${experiment.name}, version ${version}.\n\n${body}`)
    } catch (e) { prError = [(e as Problem).message, ...((e as Problem).details ?? [])].join(' ') }
  }
  const sent = Object.fromEntries(plan.written.map((p) => [p, getToken(plan.tokens, p) as Token]))
  const record: PushRecord = { ...entry, sent, siteId: site.id, site: site.name, commit, mode: site.push, branch: site.push === 'pr' ? branch : site.branch, prUrl, prError }
  addPush(record)
  return record
}
