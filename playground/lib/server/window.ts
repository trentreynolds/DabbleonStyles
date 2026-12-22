import { emit } from './bus'
import { Problem, newId } from './store'

/*
 * Selecting something on a page can only happen in the window that has the page
 * open, so Claude's tools ask it and wait for the answer.
 */
type Waiting = { resolve: (value: unknown) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }
const shared = globalThis as typeof globalThis & { styleStudioWindows?: { open: string[]; waiting: Map<string, Waiting> } }
const state: { open: string[]; waiting: Map<string, Waiting> } = (shared.styleStudioWindows ??= { open: [], waiting: new Map() })

/** Windows in the order they were last used; the last one gets asked. */
export const closed = (id: string) => { state.open = state.open.filter((w) => w !== id) }
export const opened = (id: string) => { if (id) { closed(id); state.open.push(id) } }
export const focused = ({ window: id }: { window: string }) => { if (state.open.includes(id)) opened(id) }

export function ask(action: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const window = state.open.at(-1)
  if (!window) throw new Problem('Style Studio’s window isn’t open.', ['Ask the person to open Style Studio, then try again.'], 409)
  const id = newId('ask')
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { state.waiting.delete(id); reject(new Problem('Style Studio’s window didn’t answer.', ['It may still be loading a page. Try again in a moment.'], 504)) }, 25_000)
    state.waiting.set(id, { resolve, reject, timer })
    emit({ kind: 'ask', window, id, action, args })
  })
}

export function answer({ id, result, error, details }: { id: string; result?: unknown; error?: string; details?: string[] }) {
  const waiting = state.waiting.get(id)
  if (!waiting) return
  clearTimeout(waiting.timer)
  state.waiting.delete(id)
  if (error) waiting.reject(new Problem(error, details ?? []))
  else waiting.resolve(result ?? null)
}
