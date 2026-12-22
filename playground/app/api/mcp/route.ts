import { refuse } from '../../../lib/server/guard'
import { handle } from '../../../lib/server/mcp'

export const runtime = 'nodejs'

/** MCP over Streamable HTTP, stateless: each POST gets a plain JSON answer. */
export async function POST(request: Request) {
  const refused = refuse(request)
  if (refused) return refused
  const body = await request.json().catch(() => null)
  const messages = Array.isArray(body) ? body : [body]
  if (!messages.every((m) => typeof m === 'object' && m !== null && typeof m.method === 'string'))
    // A client answering us; nothing here ever asks.
    return messages.every((m) => m && ('result' in m || 'error' in m)) ? new Response(null, { status: 202 }) : Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Not a JSON-RPC message' } }, { status: 400 })
  const answers = (await Promise.all(messages.map(handle))).filter(Boolean)
  if (!answers.length) return new Response(null, { status: 202 })
  return Response.json(Array.isArray(body) ? answers : answers[0])
}

/** No server-initiated stream. */
export const GET = () => new Response(null, { status: 405, headers: { allow: 'POST' } })
