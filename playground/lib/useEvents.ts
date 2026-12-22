'use client'

import { useEffect, useRef } from 'react'
import { Refused, api } from './client'
import type { StudioEvent } from './types'

type Handlers = {
  /** Something changed on disk, or the connection came back after a gap. */
  onLibrary: () => void
  onDraft: (experimentId: string) => void
  onUi: () => void
  /** Something Claude asked this window to do. Whatever it returns goes back to Claude. */
  onAsk: (action: string, args: Record<string, unknown>) => unknown
}

/** Changes made outside this window, mostly by Claude. */
export function useEvents(handlers: Handlers) {
  const latest = useRef(handlers)
  latest.current = handlers
  useEffect(() => {
    const id = Math.random().toString(36).slice(2)
    const events = new EventSource(`/api/events?window=${id}`)
    let lost = false
    events.onerror = () => { lost = true }
    events.onopen = () => { if (lost) { lost = false; latest.current.onLibrary() } }
    events.onmessage = async ({ data }) => {
      const event = JSON.parse(data) as StudioEvent
      if (event.kind === 'draft') { if (event.by === 'claude') latest.current.onDraft(event.experimentId) }
      else if (event.kind === 'library') latest.current.onLibrary()
      else if (event.kind === 'ui') { if (event.by === 'claude') latest.current.onUi() }
      else {
        try { await api.answer(event.id, { result: await latest.current.onAsk(event.action, event.args) }) }
        catch (e) { api.answer(event.id, { error: (e as Error).message, details: (e as Refused).details }).catch(() => {}) }
      }
    }
    const onFocus = () => { api.focused(id).catch(() => {}) }
    window.addEventListener('focus', onFocus)
    return () => { events.close(); window.removeEventListener('focus', onFocus) }
  }, [])
}
