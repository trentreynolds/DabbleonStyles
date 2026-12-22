'use client'

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { SIZES } from '../../scripts/lib/tokens.mjs'
import type { PageView } from '../lib/page/view'
import type { Size } from '../lib/types'
import styles from './studio.module.css'

type Props = {
  src: string
  title: string
  size: Size
  view: PageView | null
  selected: Element | null
  /** Elements to point out, such as everywhere a shared style is used. */
  places: Element[]
  /** Height at the bottom that the toolbar hides. */
  covered: number
  onLoad: (doc: Document) => void
  onSelect: (el: Element | null) => void
}

const MOST_PLACES = 80
const MARGIN = 24

/**
 * The page copy at its true width, shrunk to fit. A clear layer sits over it
 * and takes every click, so links never fire and the copy needs no scripts.
 */
export function PageFrame({ src, title, size, view, selected, places, covered, onLoad, onSelect }: Props) {
  const [box, setBox] = useState({ width: 0, height: 0 })
  const space = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const marks = useRef<HTMLDivElement>(null)
  const pointed = useRef<Element | null>(null)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(space.current!)
    return () => observer.disconnect()
  }, [])
  const least = SIZES[size].width as number
  // A desktop page uses a bigger window when there is one.
  const width = size === 'desktop' ? Math.max(least, Math.floor(box.width)) : least
  const scale = box.width ? Math.min(1, box.width / width) : 1

  // The page keeps its height when the toolbar opens, or everything sized to
  // the window would jump. It gets room to scroll clear of the toolbar instead.
  useEffect(() => {
    if (!view) return
    view.doc.documentElement.style.paddingBottom = covered ? `${covered / scale}px` : ''
    const at = selected && covered && view.box(selected)
    if (!at) return
    const room = (box.height - covered) / scale
    const under = at.y + at.height - room
    const move = at.height < room - 2 * MARGIN ? (under > 0 ? under + MARGIN : 0) : at.y > room / 2 ? at.y - MARGIN : 0
    if (move) view.doc.defaultView!.scrollBy({ top: move, behavior: 'instant' })
  }, [view, selected, covered, scale, box.height])

  const loaded = useCallback(() => {
    const doc = frame.current?.contentDocument
    if (doc && doc.URL !== 'about:blank') { pointed.current = null; onLoad(doc) }
  }, [onLoad])

  // It can finish loading before React is listening for it.
  useEffect(() => { if (frame.current?.contentDocument?.readyState === 'complete') loaded() }, [src, loaded])

  // The page can scroll, and its pictures can arrive late, so the marks are
  // placed again on every frame rather than on events the copy can't send.
  useEffect(() => {
    if (!view) return
    let request = 0
    const place = () => {
      request = requestAnimationFrame(place)
      const host = marks.current
      if (!host) return
      const wanted: { el: Element; kind: string; label: string }[] = []
      for (const el of places.slice(0, MOST_PLACES)) if (el !== selected) wanted.push({ el, kind: 'place', label: '' })
      const over = pointed.current
      if (over && over !== selected && over.isConnected) wanted.push({ el: over, kind: 'pointed', label: view.name(over).noun })
      if (selected) wanted.push({ el: selected, kind: 'selected', label: '' })
      while (host.children.length < wanted.length) host.append(document.createElement('div'))
      ;[...host.children].forEach((node, i) => {
        const mark = node as HTMLElement
        const at = wanted[i] && view.box(wanted[i].el)
        mark.hidden = !at
        if (!at) return
        mark.dataset.kind = wanted[i].kind
        mark.dataset.label = wanted[i].label
        mark.toggleAttribute('data-low', at.y * scale < 28)
        mark.style.transform = `translate(${at.x * scale}px, ${at.y * scale}px)`
        mark.style.width = `${at.width * scale}px`
        mark.style.height = `${at.height * scale}px`
      })
    }
    place()
    return () => cancelAnimationFrame(request)
  }, [view, selected, places, scale])

  // React listens for wheel passively, and this one has to stop the default.
  useEffect(() => {
    const node = layer.current!
    const onWheel = (e: WheelEvent) => {
      if (!view || e.ctrlKey) return
      e.preventDefault()
      const step = e.deltaMode === 1 ? 16 : 1
      let el = pointed.current
      const win = view.doc.defaultView!
      // A row that scrolls sideways, or an open pop-up, moves before the page does.
      for (; el && el !== view.doc.body && el !== view.doc.documentElement; el = el.parentElement) {
        const style = win.getComputedStyle(el)
        const across = Math.abs(e.deltaX) > Math.abs(e.deltaY)
        const can = across ? /auto|scroll/.test(style.overflowX) && el.scrollWidth > el.clientWidth : /auto|scroll/.test(style.overflowY) && el.scrollHeight > el.clientHeight
        if (can) { el.scrollBy({ left: e.deltaX * step, top: e.deltaY * step, behavior: 'instant' }); return }
      }
      win.scrollBy({ left: (e.deltaX * step) / scale, top: (e.deltaY * step) / scale, behavior: 'instant' })
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [view, scale])

  const at = (e: PointerEvent) => {
    const r = layer.current!.getBoundingClientRect()
    return view?.pick((e.clientX - r.left) / scale, (e.clientY - r.top) / scale) ?? null
  }
  const onKey = (e: KeyboardEvent) => {
    if (!view) return
    const win = view.doc.defaultView!
    const page = win.innerHeight * 0.85
    const scroll: Record<string, number> = { PageDown: page, PageUp: -page, ' ': e.shiftKey ? -page : page }
    if (e.key in scroll) { e.preventDefault(); return win.scrollBy(0, scroll[e.key]) }
    const from = selected ?? view.doc.body
    const next = { ArrowUp: from.parentElement, ArrowDown: from.firstElementChild, ArrowRight: from.nextElementSibling, ArrowLeft: from.previousElementSibling }[e.key]
    if (next === undefined) return
    e.preventDefault()
    if (next && view.doc.body.contains(next)) { onSelect(next); next.scrollIntoView({ block: 'nearest' }) }
  }

  return (
    <div className={styles.frameSpace} ref={space}>
      <div className={styles.frameBox} style={{ width: width * scale }}>
        <iframe key={src} ref={frame} src={src} title={title} onLoad={loaded} tabIndex={-1} sandbox="allow-same-origin" style={{ width, height: box.height / scale, transform: `scale(${scale})` }} />
        <div ref={layer} className={styles.layer} tabIndex={0} role="application" aria-label={`${title}. Click something to change it, or use the arrow keys to move between elements.`}
          onPointerMove={(e) => { pointed.current = at(e) }} onPointerLeave={() => { pointed.current = null }}
          onClick={(e) => onSelect(at(e as unknown as PointerEvent))} onKeyDown={onKey}>
          <div ref={marks} aria-hidden="true" />
        </div>
      </div>
    </div>
  )
}
