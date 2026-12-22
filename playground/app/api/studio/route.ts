import type { PushRequest, Site, Ui } from '../../../lib/types'
import { cssFiles, indexCss } from '../../../lib/server/css'
import { checkSite, deployStatus, readSite } from '../../../lib/server/git'
import { refuse } from '../../../lib/server/guard'
import { checkPullRequests, executePush, planPush } from '../../../lib/server/push'
import { sitePages } from '../../../lib/server/replica'
import * as store from '../../../lib/server/store'
import { answer, focused } from '../../../lib/server/window'

export const runtime = 'nodejs'

const actions: Record<string, (a: any) => unknown> = {
  snapshot: () => store.snapshot(),
  open: ({ id }) => store.openExperiment(id),
  version: ({ id, n }) => store.versionTokens(id, n),
  create: ({ name }) => store.createExperiment(name, store.starterTokens(), { note: 'From the design system' }),
  fork: ({ id, name, version }) => store.forkExperiment(id, name, version ?? null),
  rename: ({ id, name }) => store.renameExperiment(id, name),
  remove: ({ id }) => store.deleteExperiment(id),
  edit: ({ id, changes, label, touched, by }) => store.editDraft(id, changes, by === 'claude' ? 'claude' : 'you', label, touched),
  undoEntry: ({ id, entryId }) => store.undoEntry(id, entryId),
  saveVersion: ({ id, note }) => store.saveVersion(id, note),
  restore: ({ id, n }) => store.restoreVersion(id, n),
  setLibrary: ({ dir }) => store.setLibraryDir(dir),
  ui: (patch: Partial<Ui>) => store.setUi(patch),

  saveSite: async (site: Site) => {
    const clean = await checkSite({ ...site, id: site.id || store.newId(site.name) })
    store.putSite(clean)
    return clean
  },
  removeSite: ({ id }) => store.removeSite(id),
  site: ({ id }) => readSite(store.siteById(id)),
  /** Everything needed to work on a site: its draft, brought up to date, and where its styles are written. */
  openSite: async ({ id, experimentId }) => {
    const site = store.siteById(id)
    const state = await readSite(site)
    checkPullRequests(site).catch(() => {}) // GitHub being out of reach is no reason not to work
    const opened = store.draftForSite(site, state.tokens, experimentId)
    store.setUi({ siteId: id, experimentId: opened })
    return { experimentId: opened, state, sources: indexCss(await cssFiles(site, state.commit)) }
  },
  pages: ({ id }) => sitePages(store.siteById(id)),
  answer,
  focused,
  importSite: async ({ id, name }) => {
    const site = store.siteById(id)
    const { tokens, commit } = await readSite(site)
    return store.createExperiment(name || `${site.name} draft`, tokens, { siteId: id, base: tokens, note: `Imported from ${site.name} at ${commit.slice(0, 7)}` })
  },

  plan: async (request: PushRequest) => (await planPush(request)).plan,
  push: ({ expected, ...request }: PushRequest & { expected: string }) => executePush(request, expected),
  deploy: ({ id }) => {
    const push = store.listPushes().find((p) => p.id === id)
    if (!push) throw new store.Problem('That push isn’t in this library.', [], 404)
    return deployStatus(store.siteById(push.siteId), push)
  },
}

/** Lets the Mac app tell a running Style Studio from anything else on the port. */
export function GET(request: Request) {
  return refuse(request) ?? Response.json({ app: 'style-studio' })
}

export async function POST(request: Request) {
  const refused = refuse(request, { requireOrigin: true })
  if (refused) return refused
  const body = await request.json().catch(() => null)
  const action = body && Object.hasOwn(actions, body.action) ? actions[body.action] : null
  if (!action) return Response.json({ error: 'Unknown request.' }, { status: 400 })
  try {
    return Response.json((await action(body.args ?? {})) ?? null)
  } catch (e) {
    if (e instanceof store.Problem) return Response.json({ error: e.message, details: e.details }, { status: e.status })
    console.error(e)
    return Response.json({ error: (e as Error).message }, { status: 500 })
  }
}
