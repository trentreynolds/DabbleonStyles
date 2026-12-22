import { listen } from '../../../lib/server/bus'
import { refuse } from '../../../lib/server/guard'
import { closed, opened } from '../../../lib/server/window'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Tells open windows that something changed, most usefully when Claude changed it. */
export function GET(request: Request) {
  const refused = refuse(request)
  if (refused) return refused
  const id = new URL(request.url).searchParams.get('window') ?? ''
  const encoder = new TextEncoder()
  let stop = () => {}
  const stream = new ReadableStream({
    start(controller) {
      const send = (text: string) => { try { controller.enqueue(encoder.encode(text)) } catch { stop() } }
      const off = listen((event) => (event.kind !== 'ask' || event.window === id) && send(`data: ${JSON.stringify(event)}\n\n`))
      const beat = setInterval(() => send(': still here\n\n'), 25_000)
      stop = () => { off(); clearInterval(beat); closed(id) }
      request.signal.addEventListener('abort', stop)
      opened(id)
      send(': connected\n\n')
    },
    cancel() { stop() },
  })
  return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform' } })
}
