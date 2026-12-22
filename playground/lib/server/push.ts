import { changedPaths, conflicts, elementName, elementOf, merge } from '../../../scripts/lib/elements.mjs'
import { flatten, getToken, serialize, validate } from '../../../scripts/lib/tokens.mjs'
import { describeChanges, diffFile } from '../diff'
import type { Conflict, FlatToken, PushPlan, PushRecord, PushRequest, SiteMeta, Tokens } from '../types'
import { commitAndPush, metaPath, openPullRequest, readSite } from './git'
import { Problem, addPush, newId, openExperiment, siteById, versionForPush } from './store'

const elementsIn = (paths: string[]) => [...new Set(paths.map((p) => elementName(elementOf(p)) as string))]
const list = (names: string[]) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

const headline = (request: PushRequest, written: string[], experiment: string) => {
  const what = request.whole ? 'All styles' : list(elementsIn(request.paths.filter((p) => written.includes(p))))
  return `${what || 'Styles'} from ${experiment}`
}

/** Works out exactly what a push would write, without writing anything. */
export async function planPush(request: PushRequest) {
  const site = siteById(request.siteId)
  const [state, experiment] = [await readSite(site), openExperiment(request.experimentId)]
  const mine = experiment.tokens
  const paths = request.paths.filter((p) => getToken(mine, p))
  const next = (request.whole ? structuredClone(mine) : merge(state.tokens, mine, paths, request.choices)) as Tokens
  const written = changedPaths(state.tokens, next) as string[]
  const kept = new Set((flatten(next) as FlatToken[]).map((t) => t.path))
  const removed = (flatten(state.tokens) as FlatToken[]).map((t) => t.path).filter((p) => !kept.has(p))
  const text = serialize(next)
  const changed = written.length + removed.length > 0
  const plan: PushPlan = {
    commit: state.commit,
    conflicts: request.whole ? [] : (conflicts(state.tokens, mine, paths) as Conflict[]),
    problems: validate(next) as string[],
    removed,
    written,
    diff: changed ? diffFile(site.tokensPath, state.text, text) : null,
    message: `${headline(request, written, experiment.name)}\n\n${describeChanges(state.tokens, next)}`,
    tokens: next,
  }
  return { plan, site, state, text, experiment }
}

/**
 * The real push. Only the app's own Push button leads here; the MCP server has
 * no route to it. `expected` is the site commit the person reviewed.
 */
export async function executePush(request: PushRequest, expected: string): Promise<PushRecord> {
  const { plan, site, state, text, experiment } = await planPush(request)
  if (state.commit !== expected) throw new Problem(`${site.name} changed since you reviewed this. Look over the new diff, then push again.`, [], 409)
  if (plan.problems.length) throw new Problem('The result has problems, so nothing was pushed.', plan.problems, 422)
  if (!plan.diff) throw new Problem(`${site.name} already has these values, so there is nothing to push.`)
  const open = plan.conflicts.filter((c) => !c.missing && !request.choices[c.path])
  if (open.length) throw new Problem('Choose what to do with each difference first.', open.map((c) => c.path), 422)

  const version = versionForPush(experiment.id, `Pushed to ${site.name}`)
  const id = newId('push')
  const at = new Date().toISOString()
  const origin = { experiment: experiment.name, experimentId: experiment.id, version, at, push: id }
  const entry = { id, at, experiment: experiment.name, experimentId: experiment.id, version, elements: request.whole ? ['Everything'] : elementsIn(plan.written), basedOn: state.commit }
  const meta: SiteMeta = {
    tokens: { ...state.meta.tokens, ...Object.fromEntries(plan.written.map((p) => [p, origin])) },
    pushes: [...state.meta.pushes, entry],
  }
  for (const path of plan.removed) delete meta.tokens[path]

  // The commit can't contain its own hash, so it carries the push id instead:
  // `git log --grep <id>` finds it from tokens.meta.json.
  const title = `${headline(request, plan.written, experiment.name)} (version ${version})`
  const body = plan.message.split('\n').slice(2).join('\n')
  const branch = `style-studio/${id}`
  const files = { [site.tokensPath]: text, [metaPath(site)]: `${JSON.stringify(meta, null, 2)}\n` }
  const commit = await commitAndPush(site, state.commit, files, `${title}\n\n${body}\n\nStyle-Studio-Push: ${id}`, branch)

  let prUrl: string | null = null
  let prError: string | null = null
  if (site.push === 'pr') {
    try { prUrl = await openPullRequest(site, branch, title, `Pushed from Style Studio.\n\n${body}`) }
    catch (e) { prError = [(e as Problem).message, ...((e as Problem).details ?? [])].join(' ') }
  }
  const record: PushRecord = { ...entry, siteId: site.id, site: site.name, commit, mode: site.push, branch: site.push === 'pr' ? branch : site.branch, prUrl, prError }
  addPush(record)
  return record
}
