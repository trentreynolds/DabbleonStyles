import type { Deploy, Experiment, OpenExperiment, PushPlan, PushRecord, PushRequest, Site, SiteState, Snapshot, Tokens, Ui } from './types'

export class Refused extends Error {
  constructor(message: string, public details: string[] = []) { super(message) }
}

async function call<T>(action: string, args: unknown = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch('/api/studio', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, args }) })
  } catch {
    throw new Refused('Style Studio’s server isn’t answering. Reopen the app, or run npm run studio again.')
  }
  const result = await response.json()
  if (!response.ok) throw new Refused(result.error, result.details)
  return result as T
}

export const api = {
  snapshot: () => call<Snapshot>('snapshot'),
  open: (id: string) => call<OpenExperiment>('open', { id }),
  version: (id: string, n: number) => call<Tokens>('version', { id, n }),
  create: (name: string) => call<Experiment>('create', { name }),
  fork: (id: string, name: string, version?: number) => call<Experiment>('fork', { id, name, version }),
  rename: (id: string, name: string) => call('rename', { id, name }),
  remove: (id: string) => call('remove', { id }),
  edit: (id: string, changes: { path: string; type: string; token: unknown }[], label?: string) => call('edit', { id, changes, label }),
  undoEntry: (id: string, entryId: string) => call('undoEntry', { id, entryId }),
  saveVersion: (id: string, note: string) => call<number>('saveVersion', { id, note }),
  restore: (id: string, n: number) => call('restore', { id, n }),
  setLibrary: (dir: string) => call('setLibrary', { dir }),
  ui: (patch: Partial<Ui>) => call('ui', patch),
  saveSite: (site: Site) => call<Site>('saveSite', site),
  removeSite: (id: string) => call('removeSite', { id }),
  site: (id: string) => call<SiteState>('site', { id }),
  importSite: (id: string, name: string) => call<Experiment>('importSite', { id, name }),
  plan: (request: PushRequest) => call<PushPlan>('plan', request),
  push: (request: PushRequest, expected: string) => call<PushRecord>('push', { ...request, expected }),
  deploy: (id: string) => call<Deploy>('deploy', { id }),
}
