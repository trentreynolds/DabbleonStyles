'use client'

import { useEffect, useLayoutEffect, useState } from 'react'
import type { PreviewState } from '../lib/types'
import { ComponentsTab } from './preview/ComponentsTab'
import { PageTab } from './preview/PageTab'
import { TypeTab } from './preview/TypeTab'

const OUTLINED: Record<string, string> = { buttons: '.ds-button', cards: '.ds-card', inputs: '.ds-input', nav: '.ds-nav', badges: '.ds-badge', typography: ':is(h1, h2, h3, h4, p):not(.eyebrow)' }

/**
 * Runs inside a preview frame. The parent sends the stylesheet the generator
 * would write for some tokens; it replaces the built-in one wholesale, so
 * nothing here knows about individual tokens.
 */
export function Preview() {
  const [state, setState] = useState<PreviewState | null>(null)

  useEffect(() => {
    // Set while following another frame, so following isn't reported as scrolling.
    let following = false
    const root = document.documentElement
    const room = () => root.scrollHeight - root.clientHeight
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return
      if (event.data?.kind === 'style-studio') setState(event.data as PreviewState)
      if (event.data?.kind === 'style-studio-scroll-to') {
        const top = Math.round(event.data.ratio * room())
        if (Math.abs(top - root.scrollTop) > 1) { following = true; root.scrollTop = top }
      }
    }
    const onScroll = () => {
      if (following) { following = false; return }
      if (room() > 0) window.parent.postMessage({ kind: 'style-studio-scroll', ratio: root.scrollTop / room() }, window.location.origin)
    }
    window.addEventListener('message', onMessage)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.parent.postMessage({ kind: 'style-studio-ready' }, window.location.origin)
    return () => { window.removeEventListener('message', onMessage); window.removeEventListener('scroll', onScroll) }
  }, [])

  // The components animate their own hover changes. A token edit should land at
  // once instead, so transitions are off while the new styles are applied.
  useLayoutEffect(() => {
    if (!state) return
    const still = document.head.appendChild(document.createElement('style'))
    still.textContent = '*, *::before, *::after { transition: none !important; }'
    const root = document.documentElement
    root.dataset.theme = state.theme
    if (state.world) root.dataset.world = state.world
    else delete root.dataset.world
    void document.body.offsetHeight // apply the styles before transitions return
    still.remove()
  }, [state])

  const tab = state?.tab ?? 'components'
  const outlined = state?.outline.map((id) => OUTLINED[id]).filter(Boolean).join(', ')
  return (
    <>
      {state && <style dangerouslySetInnerHTML={{ __html: state.css }} />}
      {outlined && <style>{`${outlined} { outline: var(--border-thick) dashed var(--info); outline-offset: var(--space-2); }`}</style>}
      {tab === 'components' && <ComponentsTab />}
      {tab === 'type' && <TypeTab />}
      {tab === 'page' && <PageTab />}
    </>
  )
}
