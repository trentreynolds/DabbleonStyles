import type { DiffLine, FileDiff, TokenValue } from './types'

const CONTEXT = 2

/** Line diff with a little context. Longest common subsequence, after trimming the ends that match. */
export function diffFile(path: string, before: string, after: string): FileDiff {
  const a = before.split('\n')
  const b = after.split('\n')
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++

  const x = a.slice(start, a.length - end)
  const y = b.slice(start, b.length - end)
  const lcs = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1))
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      lcs[i][j] = x[i] === y[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])

  const all: DiffLine[] = a.slice(0, start).map((text) => ({ kind: 'same', text }))
  let i = 0
  let j = 0
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { all.push({ kind: 'same', text: x[i++] }); j++ }
    else if (i < x.length && (j >= y.length || lcs[i + 1][j] >= lcs[i][j + 1])) all.push({ kind: 'remove', text: x[i++] })
    else all.push({ kind: 'add', text: y[j++] })
  }
  all.push(...a.slice(a.length - end).map((text): DiffLine => ({ kind: 'same', text })))

  const near = all.map(() => false)
  all.forEach((line, at) => {
    if (line.kind === 'same') return
    for (let k = Math.max(0, at - CONTEXT); k <= Math.min(all.length - 1, at + CONTEXT); k++) near[k] = true
  })
  const lines: DiffLine[] = []
  all.forEach((line, at) => {
    if (near[at]) lines.push(line)
    else if (lines.length && lines.at(-1)!.kind !== 'gap') lines.push({ kind: 'gap', text: '' })
  })
  if (lines.at(-1)?.kind === 'gap') lines.pop()

  const count = (kind: DiffLine['kind']) => all.filter((l) => l.kind === kind).length
  return { path, added: count('add'), removed: count('remove'), lines }
}

export const show = (v: TokenValue | undefined) =>
  v === undefined ? 'none' : typeof v === 'string' ? v : Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? `${v.offsetY} ${v.blur} ${v.color}` : String(v)
