'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './client'
import type { OpenedSite, SitePage } from './types'

const REFRESH_MS = 60_000

/** The site being worked on: its styles as they are now, where they are written, and its pages. */
export function useSite(siteId: string | null, draftId: string | null, before: () => Promise<unknown>, onMoved: () => void, onError: (e: unknown) => void) {
  const [opened, setOpened] = useState<(OpenedSite & { siteId: string }) | null>(null)
  const [pages, setPages] = useState<SitePage[]>([])
  const now = useRef(opened)
  now.current = opened
  const checked = useRef(0)
  const written = useRef<{ siteId: string; sources: OpenedSite['sources'] } | null>(null) // outlives a change of draft
  const calls = useRef({ before, onMoved, onError })
  calls.current = { before, onMoved, onError }

  /** Reads the site again. Anything unsent is saved first, so bringing the draft up to date can't lose it. */
  const refresh = useCallback(async () => {
    if (!siteId) return
    checked.current = Date.now()
    try {
      await calls.current.before()
      const next = await api.openSite(siteId, now.current?.siteId === siteId ? now.current.experimentId : draftId)
      const was = now.current
      if (was?.siteId === siteId && was.state.commit === next.state.commit && was.experimentId === next.experimentId) return
      // Keeps the same object when the styles are written the same, so the page isn't copied again for nothing.
      const last = written.current
      const sources = last?.siteId === siteId && JSON.stringify(last.sources) === JSON.stringify(next.sources) ? last.sources : next.sources
      written.current = { siteId, sources }
      setOpened({ ...next, sources, siteId })
      if (was?.siteId === siteId) calls.current.onMoved()
    } catch (e) { calls.current.onError(e) }
  }, [siteId, draftId])

  useEffect(() => {
    let current = true
    if (now.current?.siteId !== siteId || now.current?.experimentId !== draftId) { setOpened(null); now.current = null }
    refresh()
    if (siteId) api.pages(siteId).then((p) => current && setPages(p), () => current && setPages([]))
    else setPages([])
    return () => { current = false }
  }, [siteId, draftId, refresh])

  useEffect(() => {
    const onFocus = () => { if (Date.now() - checked.current > REFRESH_MS) refresh() }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh])

  return { opened: opened?.siteId === siteId ? opened : null, pages, refresh }
}
