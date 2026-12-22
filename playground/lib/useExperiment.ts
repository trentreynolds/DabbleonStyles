'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { applyChanges, changesBetween } from '../../scripts/lib/elements.mjs'
import { validate } from '../../scripts/lib/tokens.mjs'
import { Refused, api } from './client'
import type { Change, OpenExperiment, Tokens } from './types'

/** Edits to one token this close together undo as a single step (a slider drag). */
const COALESCE_MS = 800
const SAVE_MS = 350

const patch = (changes: Change[]) => changes.map((c) => ({ path: c.path, type: c.type, token: c.after }))
const reverse = (changes: Change[]) => changes.map((c) => ({ path: c.path, type: c.type, token: c.before }))

/**
 * The open experiment. Edits show at once and are sent as per-token patches, so
 * an edit here and one from Claude to another token don't overwrite each other.
 */
export function useExperiment(id: string | null, onError: (e: unknown) => void) {
  const [experiment, setExperiment] = useState<OpenExperiment | null>(null)
  const [tokens, setTokens] = useState<Tokens | null>(null)
  const [past, setPast] = useState<Change[][]>([])
  const now = useRef<Tokens | null>(null) // what is on screen
  const synced = useRef<Tokens | null>(null) // what the server has
  const openId = useRef<string | null>(null)
  const lastEdit = useRef({ key: '', at: 0 })
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const show = (next: Tokens | null) => { now.current = next; setTokens(next) }
  /** One request at a time, so a reload can't come back without an edit still on its way. */
  const enqueue = useCallback(<T,>(work: () => Promise<T>) => {
    const next = queue.current.then(work)
    queue.current = next.catch(() => {})
    return next
  }, [])

  const load = useCallback((external = false) => enqueue(async () => {
    if (!id) return
    const fresh = await api.open(id)
    if (openId.current !== id) return
    const before = synced.current
    const pending = before && now.current ? (changesBetween(before, now.current) as Change[]) : []
    if (before && external) {
      const theirs = changesBetween(before, fresh.tokens) as Change[]
      if (theirs.length) setPast((p) => [...p.slice(-99), theirs])
      lastEdit.current = { key: '', at: 0 }
    }
    synced.current = fresh.tokens
    setExperiment(fresh)
    show(pending.length ? (applyChanges(fresh.tokens, patch(pending)) as Tokens) : fresh.tokens)
  }).catch(onError), [id, enqueue, onError])

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const target = openId.current
    return enqueue(async () => {
      if (!target || target !== openId.current || !synced.current || !now.current) return
      const changes = changesBetween(synced.current, now.current) as Change[]
      if (!changes.length) return
      const sent = now.current
      await api.edit(target, patch(changes))
      synced.current = sent
    })
  }, [enqueue])

  useEffect(() => {
    openId.current = id
    synced.current = null
    show(null)
    setExperiment(null)
    setPast([])
    load()
    return () => { flush().catch(onError) }
  }, [id, load, flush, onError])

  const commit = useCallback((next: Tokens, key = '') => {
    const current = now.current
    if (!current) return
    // Alias loops are the one thing the controls could produce that can't be drawn.
    const problems = validate(next) as string[]
    if (problems.length) return onError(new Refused('That change can’t be used.', problems))
    const changes = changesBetween(current, next) as Change[]
    if (!changes.length) return
    const at = Date.now()
    const continues = key !== '' && lastEdit.current.key === key && at - lastEdit.current.at < COALESCE_MS
    lastEdit.current = { key, at }
    setPast((p) => {
      const last = p.at(-1)
      if (!continues || !last) return [...p.slice(-99), changes]
      return [...p.slice(0, -1), changes.map((c) => ({ ...c, before: last.find((l) => l.path === c.path)?.before ?? c.before }))]
    })
    show(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => flush().catch(onError), SAVE_MS)
  }, [flush, onError])

  const undo = useCallback(() => {
    const last = past.at(-1)
    if (!last || !now.current) return
    setPast(past.slice(0, -1))
    lastEdit.current = { key: '', at: 0 }
    show(applyChanges(now.current, reverse(last)) as Tokens)
    flush().catch(onError)
  }, [past, flush, onError])

  return { experiment, tokens, commit, undo, canUndo: past.length > 0, load, flush }
}
