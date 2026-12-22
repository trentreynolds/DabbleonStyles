'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { applyChanges, changesBetween } from '../../scripts/lib/elements.mjs'
import { validate } from '../../scripts/lib/tokens.mjs'
import { Refused, api } from './client'
import type { Change, EditNote, OpenExperiment, Tokens, Touch } from './types'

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
  const [future, setFuture] = useState<Change[][]>([])
  const [touched, setTouched] = useState<Record<string, Touch>>({})
  const now = useRef<Tokens | null>(null) // what is on screen
  const synced = useRef<Tokens | null>(null) // what the server has
  const openId = useRef<string | null>(null)
  const lastEdit = useRef({ key: '', at: 0 })
  const note = useRef<EditNote>({}) // about the edits not sent yet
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
      if (theirs.length) { setPast((p) => [...p.slice(-99), theirs]); setFuture([]) }
      lastEdit.current = { key: '', at: 0 }
    }
    synced.current = fresh.tokens
    setExperiment(fresh)
    setTouched((t) => ({ ...fresh.touched, ...t }))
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
      const about = note.current
      note.current = {}
      await api.edit(target, patch(changes), about)
      if (openId.current === target) synced.current = sent
    })
  }, [enqueue])

  useEffect(() => {
    openId.current = id
    synced.current = null
    show(null)
    setExperiment(null)
    setPast([]); setFuture([]); setTouched({})
    note.current = {}
    load()
    return () => {
      // Whatever is still unsent goes to the draft being left, not the next one.
      clearTimeout(timer.current)
      const [target, was, is, about] = [openId.current, synced.current, now.current, note.current]
      const changes = was && is ? (changesBetween(was, is) as Change[]) : []
      if (target && changes.length) enqueue(() => api.edit(target, patch(changes), about)).catch(onError)
    }
  }, [id, load, enqueue, onError])

  const commit = useCallback((next: Tokens, key = '', about: EditNote = {}) => {
    const current = now.current
    if (!current) return
    // Alias loops are the one thing the controls could produce that can't be drawn.
    const problems = validate(next) as string[]
    if (problems.length) return onError(new Refused('That change can’t be used.', problems))
    const changes = changesBetween(current, next) as Change[]
    if (!changes.length) return
    note.current = { ...about, touched: { ...note.current.touched, ...about.touched } }
    if (about.touched) setTouched((t) => ({ ...t, ...about.touched }))
    const at = Date.now()
    const continues = key !== '' && lastEdit.current.key === key && at - lastEdit.current.at < COALESCE_MS
    lastEdit.current = { key, at }
    setPast((p) => {
      const last = p.at(-1)
      if (!continues || !last) return [...p.slice(-99), changes]
      return [...p.slice(0, -1), changes.map((c) => ({ ...c, before: last.find((l) => l.path === c.path)?.before ?? c.before }))]
    })
    setFuture([])
    show(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => flush().catch(onError), SAVE_MS)
  }, [flush, onError])

  /** Moves one step between the two stacks and shows the result. */
  const step = useCallback((from: Change[][], to: (list: (l: Change[][]) => Change[][]) => void, keep: (list: Change[][]) => void, changes: (c: Change[]) => ReturnType<typeof patch>) => {
    const last = from.at(-1)
    if (!last || !now.current) return
    keep(from.slice(0, -1))
    to((l) => [...l, last])
    lastEdit.current = { key: '', at: 0 }
    show(applyChanges(now.current, changes(last)) as Tokens)
    flush().catch(onError)
  }, [flush, onError])
  const undo = useCallback(() => step(past, setFuture, setPast, reverse), [step, past])
  const redo = useCallback(() => step(future, setPast, setFuture, patch), [step, future])

  return { experiment, tokens, touched, commit, undo, redo, canUndo: past.length > 0, canRedo: future.length > 0, load, flush }
}
