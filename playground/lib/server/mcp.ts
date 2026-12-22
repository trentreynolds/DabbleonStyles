import { ELEMENTS, elementOf } from '../../../scripts/lib/elements.mjs'
import { MODES, SIZES_KEY, flatten, getToken, modeKey, resolve, withValue, withoutOverride } from '../../../scripts/lib/tokens.mjs'
import type { Choice, FlatToken, Mode, PushRequest, Tokens, Ui } from '../types'
import { readSite } from './git'
import { planPush } from './push'
import * as store from './store'

/*
 * What Claude can do. There is deliberately no push tool: prepare_push only
 * fills in the push window, and a person clicks Push.
 */
type Args = Record<string, any>
type Tool = { description: string; properties?: Record<string, unknown>; required?: string[]; run: (a: Args) => unknown }

const text = (description: string) => ({ type: 'string', description })
const choice = (description: string, values: string[]) => ({ type: 'string', enum: values, description })
const experiment = text('Experiment id. Leave out for the one open in the app.')
const size = choice('Screen size. Leave out for the main value every size uses.', ['phone', 'tablet', 'desktop'])
const theme = choice('Default light.', ['light', 'dark'])
const elements = { type: 'array', items: { type: 'string', enum: ELEMENTS.map((e) => e.id) }, description: 'Elements to include.' }

const current = (id?: string) => {
  const target = id ?? store.snapshot().ui.experimentId
  if (!target) throw new store.Problem('No experiment is open.')
  return target
}
const modeOf = (a: Args): Mode => ({ theme: a.theme === 'dark' ? 'dark' : 'light', world: a.world ?? null, size: a.size ?? null })

function editToken(a: Args, change: (tokens: Tokens, key: string) => Tokens, label: string) {
  const id = current(a.experiment)
  const tokens = store.draftOf(id)
  const token = getToken(tokens, a.path)
  if (!token) throw new store.Problem(`There is no token called ${a.path}. Use read_tokens to see the names.`, [], 404)
  store.replaceDraft(id, change(tokens, modeKey(token, modeOf(a))), 'claude', label)
  return { path: a.path, resolved: resolve(store.draftOf(id), a.path, modeOf(a)).value }
}

/** Turns element names into the tokens of those elements that differ from the site. */
async function pushRequest(a: Args): Promise<PushRequest> {
  const { ui } = store.snapshot()
  const siteId = a.site ?? ui.siteId
  if (!siteId) throw new store.Problem('No site is registered yet.')
  const experimentId = current(a.experiment)
  const whole = a.whole === true
  const site = await readSite(store.siteById(siteId))
  const wanted = new Set(a.elements ?? [])
  const mine = store.draftOf(experimentId)
  const paths = whole ? [] : (flatten(mine) as FlatToken[])
    .filter((t) => wanted.has(elementOf(t.path)) && JSON.stringify(getToken(site.tokens, t.path)) !== JSON.stringify(t.token)).map((t) => t.path)
  if (!whole && !paths.length) throw new store.Problem('Nothing in those elements differs from the site.')
  return { experimentId, siteId, whole, paths, choices: (a.choices ?? {}) as Record<string, Choice> }
}

const tools: Record<string, Tool> = {
  get_state: {
    description: 'What is on screen: the open experiment, the chosen site, view, size and theme, plus all experiments and sites with their ids.',
    run: () => {
      const { experiments, sites, ui } = store.snapshot()
      return { ui, experiments: experiments.map(({ id, name, updatedAt, versions }) => ({ id, name, updatedAt, versions: versions.length })), sites: sites.map(({ id, name, url }) => ({ id, name, url })) }
    },
  },
  read_tokens: {
    description: 'Token names and values in an experiment. {curly braces} mean the token points at another one.',
    properties: { experiment, filter: text('Only names containing this, for example "button" or "color.accent".') },
    run: (a) => (flatten(store.draftOf(current(a.experiment))) as FlatToken[]).filter((t) => !a.filter || t.path.toLowerCase().includes(String(a.filter).toLowerCase()))
      .map((t) => ({ path: t.path, type: t.type, value: t.token.$value, modes: t.token.$extensions?.[MODES], sizes: t.token.$extensions?.[SIZES_KEY] })),
  },
  set_token: {
    description: 'Change one token in an experiment. The preview updates at once and the person can undo it. Colors are #RRGGBB, dimensions like "8px" or "0.02em"; {path.to.token} points at another token. Prefer pointing at an existing token over a raw value.',
    properties: { path: text('Token name, for example card.radius'), value: { description: 'The new value, in the same shape read_tokens shows.' }, size, theme, world: text('World name, if changing a world’s own value.'), experiment },
    required: ['path', 'value'],
    run: (a) => editToken(a, (tokens, key) => withValue(tokens, a.path, key, a.value, a.size ?? null) as Tokens, `Set ${a.path}${a.size ? ` on ${a.size}` : ''}`),
  },
  clear_size_override: {
    description: 'Remove a phone, tablet or desktop override so that size uses the main value again.',
    properties: { path: text('Token name'), size, theme, experiment },
    required: ['path', 'size'],
    run: (a) => editToken(a, (tokens, key) => withoutOverride(tokens, a.path, key, a.size) as Tokens, `Cleared ${a.path} on ${a.size}`),
  },
  create_experiment: {
    description: 'Create an experiment, either from a site’s current styles or as a copy of another experiment, and open it.',
    properties: { name: text('Name'), from_site: text('Site id to import from.'), from_experiment: text('Experiment id to copy. Defaults to the open one.'), version: { type: 'integer', description: 'Copy this saved version instead of the current draft.' } },
    required: ['name'],
    run: async (a) => {
      let made
      if (a.from_site) {
        const site = store.siteById(a.from_site)
        made = store.createExperiment(a.name, (await readSite(site)).tokens, { siteId: site.id, note: `Imported from ${site.name}`, by: 'claude' })
      } else made = store.forkExperiment(current(a.from_experiment), a.name, a.version ?? null, 'claude')
      store.setUi({ experimentId: made.id }, 'claude')
      return { id: made.id, name: made.name }
    },
  },
  save_version: {
    description: 'Save the experiment’s current draft as a version that can be restored later.',
    properties: { note: text('What changed, in a few words.'), experiment },
    run: (a) => ({ version: store.saveVersion(current(a.experiment), a.note ?? '', 'claude') }),
  },
  set_view: {
    description: 'Change what the app shows. Only the settings given are changed.',
    properties: {
      experiment: text('Experiment id to open.'), site: text('Site id to compare with and push to.'),
      view: choice('draft alone, split beside the site, or flip between them', ['draft', 'split', 'flip']),
      size: choice('Screen size', ['phone', 'tablet', 'desktop', 'all']), theme, tab: choice('Preview tab', ['components', 'type', 'page']),
    },
    run: (a) => {
      if (a.experiment) store.openExperiment(a.experiment)
      if (a.site) store.siteById(a.site)
      const patch: Partial<Ui> = Object.fromEntries(Object.entries({ experimentId: a.experiment, siteId: a.site, view: a.view, size: a.size, theme: a.theme, tab: a.tab }).filter(([, v]) => v !== undefined))
      store.setUi(patch, 'claude')
      return store.getUi()
    },
  },
  read_conflicts: {
    description: 'For the given elements, list base tokens they rely on that have a different value on the site. "affects" is what else on the site would change if the experiment’s value were brought along.',
    properties: { elements, site: text('Site id. Defaults to the chosen one.'), experiment },
    required: ['elements'],
    run: async (a) => (await planPush(await pushRequest(a))).plan.conflicts,
  },
  prepare_push: {
    description: 'Fill in a push and open it in the app for review. This does NOT push: the person reviews the diff and clicks Push themselves. Returns the diff summary.',
    properties: { elements, whole: { type: 'boolean', description: 'Replace all of the site’s tokens instead of chosen elements.' }, choices: { type: 'object', additionalProperties: { type: 'string', enum: ['bring', 'keep'] }, description: 'Suggested answer per conflicting token: bring the experiment’s value, or keep the site’s.' }, site: text('Site id. Defaults to the chosen one.'), experiment },
    run: async (a) => {
      const request = await pushRequest(a)
      const { plan } = await planPush(request)
      const { experimentId, ...prepared } = request
      store.setUi({ experimentId, siteId: request.siteId, prepared }, 'claude')
      return { status: 'Open in the app, waiting for the person to click Push.', message: plan.message, conflicts: plan.conflicts, removed: plan.removed }
    },
  },
}

type Rpc = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Args }
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

/** One JSON-RPC message in, one out; null for notifications. */
export async function handle(message: Rpc): Promise<object | null> {
  const { id, method, params = {} } = message
  if (id === undefined) return null
  const reply = (result: unknown) => ({ jsonrpc: '2.0', id, result })
  const fail = (code: number, text: string) => ({ jsonrpc: '2.0', id, error: { code, message: text } })
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[1],
        capabilities: { tools: {} },
        serverInfo: { name: 'style-studio', version: '0.1.0' },
        instructions: 'Style Studio edits design tokens with a live preview the person is watching. Call get_state first. You can prepare a push but never make one: the person clicks Push in the app.',
      })
    case 'ping': return reply({})
    case 'tools/list':
      return reply({ tools: Object.entries(tools).map(([name, t]) => ({ name, description: t.description, inputSchema: { type: 'object', properties: t.properties ?? {}, required: t.required ?? [] } })) })
    case 'tools/call': {
      if (!Object.hasOwn(tools, params.name)) return fail(-32602, `Unknown tool ${params.name}`)
      const tool = tools[params.name]
      const args: Args = params.arguments ?? {}
      const lacking = (tool.required ?? []).filter((key) => args[key] === undefined)
      try {
        if (lacking.length) throw new store.Problem(`Missing: ${lacking.join(', ')}`)
        return reply({ content: [{ type: 'text', text: JSON.stringify(await tool.run(args), null, 1) }] })
      } catch (e) {
        const details = e instanceof store.Problem ? e.details : []
        return reply({ isError: true, content: [{ type: 'text', text: [(e as Error).message, ...details].join('\n') }] })
      }
    }
    default: return fail(-32601, `Unknown method ${method}`)
  }
}
