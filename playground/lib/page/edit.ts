import { applyChanges } from '../../../scripts/lib/elements.mjs'
import { MODES, SIZES_KEY, USE, aliasOf, flatten, getToken, modeKey, resolve, withValue } from '../../../scripts/lib/tokens.mjs'
import { Refused } from '../client'
import type { FlatToken, Mode, Token, Tokens, TokenValue } from '../types'
import type { Aspect } from './aspects'
import type { Field } from './view'

export type Scope = 'only' | 'everywhere'

/** Where an edit is written. A color changed in dark stays in dark; a size or a font is the same in both. */
export const editKey = (token: Token, type: string, mode: Mode) => {
  const key = modeKey(token, mode) as string
  return key === '$value' && mode.theme === 'dark' && type === 'color' ? 'dark' : key
}

/** The style an edit would go to, given what the person asked for and what is possible. */
export function targetOf(field: Field, scope: Scope) {
  const shared = field.everywhere && { path: field.everywhere.path, use: null }
  return scope === 'everywhere' ? (shared ?? field.only) : (field.only ?? shared)
}

/** The site's own steps for a kind of value, smallest first where that means something. */
export function stepsFor(tokens: Tokens, field: Aspect, mode: Mode, not?: string): { path: string; value: TokenValue }[] {
  const wanted = (t: FlatToken) => field.kind === 'font' ? /^font\.\w+\.family$/.test(t.path) : t.path.split('.')[0] === field.scale
  return (flatten(tokens) as FlatToken[]).filter((t) => t.type === field.type && wanted(t)).flatMap((t) => {
    const { value, chain } = resolve(tokens, t.path, mode) as { value: TokenValue; chain: string[] }
    return not && chain.includes(not) ? [] : [{ path: t.path, value }]
  })
}

/**
 * A copy of the tokens with one field changed. A value that is exactly one of
 * the site's steps is written as that step, so it keeps following it.
 */
export function editField(tokens: Tokens, field: Field, value: TokenValue, { scope, mode, sizeOnly }: { scope: Scope; mode: Mode; sizeOnly: boolean }): { tokens: Tokens; path: string; key: string } {
  const target = targetOf(field, scope)
  if (!target) throw new Refused('That is set in the page’s own code, so it can’t be changed here.')
  const { path, use } = target
  const step = aliasOf(value) || field.kind === 'color' ? null : stepsFor(tokens, field, mode, path).find((s) => JSON.stringify(s.value) === JSON.stringify(value) && s.path !== path)
  const next = step ? `{${step.path}}` : value

  let result = tokens
  if (use && !getToken(tokens, path)) {
    // A change for one screen size, or to a color in light or dark, leaves the others as they were.
    const was = field.token ? `{${field.token}}` : field.value
    const color = field.type === 'color'
    const seen = (theme: Mode['theme']) => field.token && resolve(tokens, field.token, { ...mode, theme }).value
    const keepDark = color && mode.theme === 'light' && seen('light') !== seen('dark')
    const token: Token = { $value: sizeOnly || (color && mode.theme === 'dark') ? was : next, $extensions: { ...(keepDark && { [MODES]: { dark: was } }), [USE]: use } }
    result = applyChanges(tokens, [{ path, type: field.type, token }]) as Tokens
  }
  const token = getToken(result, path) as Token
  const key = editKey(token, field.type, mode)
  const already = (token.$extensions?.[SIZES_KEY] as Record<string, Record<string, unknown>> | undefined)?.[mode.size ?? '']
  const size = mode.size && (sizeOnly || (already && key in already)) ? mode.size : null
  return { tokens: withValue(result, path, key, next, size) as Tokens, path, key: `${path}|${key}|${size}` }
}
