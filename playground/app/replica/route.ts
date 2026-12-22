import { refuse } from '../../lib/server/guard'
import { REPLICA_HEADERS, replica } from '../../lib/server/replica'
import { Problem, siteById } from '../../lib/server/store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const escape = (text: string) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

/** A script-free copy of one of a site's pages, for the preview frame. */
export async function GET(request: Request) {
  const refused = refuse(request)
  if (refused) return refused
  const params = new URL(request.url).searchParams
  try {
    return new Response(await replica(siteById(params.get('site') ?? ''), params.get('path') ?? '/'), { headers: REPLICA_HEADERS })
  } catch (e) {
    const known = e instanceof Problem
    if (!known) console.error(e)
    // The studio reads this instead of showing it.
    return new Response(`<!doctype html><title>Problem</title><body data-studio-problem="${escape(known ? e.message : 'That page couldn’t be copied.').replace(/"/g, '&quot;')}">${known ? e.details.map(escape).join(' ') : ''}`, { status: known ? e.status : 500, headers: REPLICA_HEADERS })
  }
}
