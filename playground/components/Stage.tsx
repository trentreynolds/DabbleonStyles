'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { SIZES } from '../../scripts/lib/tokens.mjs'
import type { PreviewState, Size } from '../lib/types'
import styles from './studio.module.css'

export type Side = { key: string; label: string; state: PreviewState | null; note?: string; url?: string }

const ALL: Size[] = ['phone', 'tablet', 'desktop']
/** Share of the width each size gets when all three are up. */
const SHARE: Record<Size, number> = { phone: 1, tablet: 1.4, desktop: 1.9 }

/** One or two sides, each at one size or all three. Scrolling any frame scrolls the rest. */
export function Stage({ sides, size }: { sides: Side[]; size: Size | 'all' }) {
  const frames = useRef(new Set<HTMLIFrameElement>())
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.kind !== 'style-studio-scroll') return
      for (const frame of frames.current)
        if (frame.contentWindow !== e.source) frame.contentWindow?.postMessage({ kind: 'style-studio-scroll-to', ratio: e.data.ratio }, window.location.origin)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const all = size === 'all'
  const cells = sides.flatMap((side) => (all ? ALL : [size]).map((s) => ({ side, size: s as Size })))
  const columns = all ? ALL.map((s) => `minmax(0, ${SHARE[s]}fr)`).join(' ') : `repeat(${sides.length}, minmax(0, 1fr))`
  return (
    <div className={styles.stage} style={{ gridTemplateColumns: columns, gridTemplateRows: all ? `repeat(${sides.length}, minmax(0, 1fr))` : 'minmax(0, 1fr)' }}>
      {cells.map(({ side, size: s }) => <Frame key={`${side.key}-${s}`} side={side} size={s} showSize={all} frames={frames.current} />)}
    </div>
  )
}

function Frame({ side, size, showSize, frames }: { side: Side; size: Size; showSize: boolean; frames: Set<HTMLIFrameElement> }) {
  const width = SIZES[size].width as number
  const [box, setBox] = useState({ width: 0, height: 0 })
  const boxRef = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const latest = useRef(side.state)
  const real = side.url !== undefined

  const send = useCallback(() => {
    if (latest.current) frame.current?.contentWindow?.postMessage(latest.current, window.location.origin)
  }, [])
  useEffect(() => { latest.current = side.state; if (!real) send() }, [side.state, real, send])

  // A frame asks once it can listen; anything sent before that is lost.
  useEffect(() => {
    if (real) return
    const onMessage = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.source === frame.current?.contentWindow && e.data?.kind === 'style-studio-ready') send()
    }
    window.addEventListener('message', onMessage)
    const element = frame.current
    if (element) frames.add(element)
    return () => { window.removeEventListener('message', onMessage); if (element) frames.delete(element) }
  }, [real, send, frames])

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(boxRef.current!)
    return () => observer.disconnect()
  }, [])

  // A real frame at the real width, so media queries behave; shrunk to fit if there is less room.
  const scale = box.width ? Math.min(1, box.width / width) : 1
  const name = `${side.label}${showSize ? `, ${size}` : ''}`
  return (
    <figure className={styles.cell}>
      <figcaption>
        <strong>{name}</strong>
        {side.note && <span className={styles.note}>{side.note}</span>}
        <span className={styles.spacer} />
        <span className={styles.note}>{width}px{scale < 1 && ` at ${Math.round(scale * 100)}%`}</span>
      </figcaption>
      <div className={styles.frameSpace} ref={boxRef}>
        <div className={styles.frameBox} style={{ width: width * scale }}>
          <iframe ref={frame} src={real ? side.url : '/preview'} title={name} sandbox={real ? 'allow-scripts allow-same-origin' : undefined} style={{ width, height: box.height / scale, transform: `scale(${scale})` }} />
        </div>
      </div>
    </figure>
  )
}
