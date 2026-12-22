import { MODES, SIZES_KEY, flatten, getToken, modeKey, resolve, withValue, withoutOverride } from '../../../scripts/lib/tokens.mjs'
import type { FlatToken, Mode, Tokens } from '../types'
import { readSite } from './git'
import * as store from './store'
import { ask } from './window'

/*
 * What Claude can do: the same things a person can, in the window the person is
 * watching. There is deliberately no push tool. review_changes only ticks
 * changes and opens the push window, and a person clicks Push.
 */
type Args = Record<string, any>
type Tool = { description: string; properties?: Record<string, unknown>; required?: string[]; run: (a: Args) => unknown }

const text = (description: string) => ({ type: 'string', description })
const flag = (description: string) => ({ type: 'boolean', description })
const choice = (description: string, values: string[]) => ({ type: 'string', enum: values, description })
const draft = text('Draft id. Leave out for the one open in the app.')
const size = choice('Screen size. Leave out for the main value every size uses.', ['phone', 'tablet', 'desktop'])
const theme = choice('Default light.', ['light', 'dark'])
const paths = { type: 'array', items: { type: 'string' }, description: 'Paths of the changes, as list_changes shows them.' }

const current = (id?: string) => {
  const target = id ?? store.snapshot().ui.experimentId
  if (!target) throw new store.Problem('No draft is open.')
  return target
}
const modeOf = (a: Args): Mode => ({ theme: a.theme === 'dark' ? 'dark' : 'light', world: a.world ?? null, size: a.size ?? null })

function editToken(a: Args, change: (tokens: Tokens, key: string) => Tokens, label: string) {
  const id = current(a.draft)
  const tokens = store.draftOf(id)
  const token = getToken(tokens, a.path)
  if (!token) throw new store.Problem(`There is no style called ${a.path}. Use read_tokens to see the names.`, [], 404)
  store.replaceDraft(id, change(tokens, modeKey(token, modeOf(a))), 'claude', label)
  return { path: a.path, resolved: resolve(store.draftOf(id), a.path, modeOf(a)).value }
}

const tools: Record<string, Tool> = {
  get_state: {
    description: 'What the person has open: site, page, screen size, the selected element, and every change not on the site yet. Start here.',
    run: async () => ({ ...(await ask('state') as object), drafts: store.listExperiments().map(({ id, name, siteId, updatedAt }) => ({ id, name, site: siteId, updatedAt })) }),
  },
  open_page: {
    description: 'Open a page of the site in the preview, or change the screen size or theme. The preview is a copy; the live site is never touched. Returns what is on the page.',
    properties: { page: text('Path such as "/podcast", or sample:page, sample:components or sample:type.'), site: text('Site id.'), size: choice('Screen size to show.', ['phone', 'tablet', 'desktop']), theme },
    run: (a) => ask('open', a),
  },
  list_elements: {
    description: 'Elements on the open page, with an id for select_element. Repeated ones, like cards in a row, are listed three times at most unless you search for them.',
    properties: { find: text('Only elements whose name, words or parents contain this.') },
    run: (a) => ask('list', a),
  },
  select_element: {
    description: 'Select an element. The person sees it outlined and its tools open. Returns what can be changed about it, the current values, the site’s own steps for sizes and spacing, and how many places each change would reach.',
    properties: { id: text('Id from list_elements.'), find: text('Or select the first match for this text.'), pointed_at: flag('Show and change how it looks with the pointer on it.') },
    run: (a) => ask('select', a),
  },
  set_style: {
    description: 'Change one thing about the selected element. The person sees it at once and can undo it. Prefer one of the site’s own steps, written {space.5} or {color.accent}, over a raw value. Raw colors are #RRGGBB and lengths are like "18px".',
    properties: {
      property: text('A property select_element listed, such as color, size, background, padding or radius.'), value: { description: 'The new value.' },
      everywhere: flag('Change the shared style it uses, everywhere on the site, instead of only this element. Say so to the person when you do.'), this_size_only: flag('Only on the screen size being shown. Not for desktop.'),
    },
    required: ['property', 'value'],
    run: (a) => ask('set', a),
  },
  clear_selection: { description: 'Close the tools and select nothing.', run: () => ask('deselect') },
  list_changes: { description: 'Every change not on the site yet, by the element it was made from.', run: () => ask('changes') },
  reset_changes: { description: 'Put changes back to what the site has.', properties: { paths }, required: ['paths'], run: (a) => ask('reset', a) },
  undo: { description: 'Undo the last change, whoever made it.', run: () => ask('undo') },
  review_changes: {
    description: 'Tick changes and open the push window for the person to look over. This does NOT push: only the person can, by clicking Push.',
    properties: { paths }, required: ['paths'], run: (a) => ask('review', a),
  },

  read_tokens: {
    description: 'The site’s named styles and their values in a draft. {curly braces} mean it points at another one.',
    properties: { draft, filter: text('Only names containing this, for example "button" or "color.accent".') },
    run: (a) => (flatten(store.draftOf(current(a.draft))) as FlatToken[]).filter((t) => !a.filter || t.path.toLowerCase().includes(String(a.filter).toLowerCase()))
      .map((t) => ({ path: t.path, type: t.type, value: t.token.$value, modes: t.token.$extensions?.[MODES], sizes: t.token.$extensions?.[SIZES_KEY] })),
  },
  set_token: {
    description: 'Change a named style directly, everywhere it is used. For one element, use select_element and set_style instead.',
    properties: { path: text('Name, for example card.radius'), value: { description: 'The new value, in the same shape read_tokens shows.' }, size, theme, world: text('World name, if changing a world’s own value.'), draft },
    required: ['path', 'value'],
    run: (a) => editToken(a, (tokens, key) => withValue(tokens, a.path, key, a.value, a.size ?? null) as Tokens, `Set ${a.path}${a.size ? ` on ${a.size}` : ''}`),
  },
  clear_size_override: {
    description: 'Remove a named style’s own phone, tablet or desktop value so that size uses the main value again.',
    properties: { path: text('Name'), size, theme, draft },
    required: ['path', 'size'],
    run: (a) => editToken(a, (tokens, key) => withoutOverride(tokens, a.path, key, a.size) as Tokens, `Cleared ${a.path} on ${a.size}`),
  },
  create_draft: {
    description: 'Start another draft, from the site as it is now or as a copy of a draft, and open it. The person’s current draft is kept.',
    properties: { name: text('Name'), from_site: text('Site id to start from.'), from_draft: text('Draft id to copy. Defaults to the open one.'), version: { type: 'integer', description: 'Copy this saved version instead of the latest.' } },
    required: ['name'],
    run: async (a) => {
      let made
      if (a.from_site) {
        const site = store.siteById(a.from_site)
        const { tokens } = await readSite(site)
        made = store.createExperiment(a.name, tokens, { siteId: site.id, base: tokens, note: `Imported from ${site.name}`, by: 'claude' })
      } else made = store.forkExperiment(current(a.from_draft), a.name, a.version ?? null, 'claude')
      store.setUi({ experimentId: made.id, siteId: made.siteId, ticked: [], ...(!made.siteId && { page: 'sample:page' }) }, 'claude')
      return { id: made.id, name: made.name }
    },
  },
  save_version: {
    description: 'Save the draft as it is now, so it can be restored later.',
    properties: { note: text('What changed, in a few words.'), draft },
    run: (a) => ({ version: store.saveVersion(current(a.draft), a.note ?? '', 'claude') }),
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
        serverInfo: { name: 'style-studio', version: '0.2.0' },
        instructions: 'Style Studio changes how a website looks, on a copy of its pages that the person is watching. Call get_state, then select_element and set_style. You can open the push window with review_changes but never push: the person clicks Push.',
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
