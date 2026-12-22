/**
 * The server can write to disk and push to Git, so it answers only this Mac.
 * Checking Host stops another site from reaching it through a rebound domain
 * name; checking Origin stops other pages in the browser from calling it.
 */
export function refuse(request: Request, { requireOrigin = false } = {}): Response | null {
  const host = request.headers.get('host') ?? ''
  const origin = request.headers.get('origin')
  const ok = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && (origin ? origin === `http://${host}` : !requireOrigin)
  return ok ? null : Response.json({ error: 'Style Studio only answers its own window on this Mac.' }, { status: 403 })
}
