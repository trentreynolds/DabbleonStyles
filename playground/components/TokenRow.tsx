'use client'

import { SIZES_KEY, aliasOf, cssName, modeKey, rawValue, resolve, sizesOf } from '../../scripts/lib/tokens.mjs'
import { ALIASING } from '../lib/groups'
import { human, tokenName, valueName } from '../lib/names'
import type { FlatToken, Mode, Tokens, TokenValue } from '../lib/types'
import { ColorField } from './ColorField'
import { ValueEditor } from './ValueEditor'
import styles from './studio.module.css'

type Props = {
  item: FlatToken
  all: FlatToken[]
  tokens: Tokens
  mode: Mode
  changed: boolean
  onChange: (path: string, value: TokenValue) => void
  onReset: (path: string) => void
  onSizeOnly: (path: string, on: boolean) => void
}

const CUSTOM = ''
const GROUP_NAMES: Record<string, string> = { palette: 'Shades', color: 'Color roles', typeScale: 'Text sizes', type: 'Text roles' }

export function TokenRow({ item, all, tokens, mode, changed, onChange, onReset, onSizeOnly }: Props) {
  const { path, type, token } = item
  const alias = aliasOf(rawValue(token, mode)) as string | null
  const resolved = resolve(tokens, path, mode).value as TokenValue
  const key = modeKey(token, mode) as string
  const sizes = sizesOf(token) as string[]
  const overrides = token.$extensions?.[SIZES_KEY] as Record<string, Record<string, unknown>> | undefined
  const here = Boolean(mode.size && overrides?.[mode.size] && key in overrides[mode.size])
  const canAlias = alias !== null || ALIASING.has(path.split('.')[0])

  // Same type only, and never a token that already leads back to this one.
  const targets = canAlias
    ? all.filter((t) => t.type === type && t.path !== path && !(resolve(tokens, t.path, mode).chain as string[]).includes(path))
    : []
  const targetGroups = [...new Set(targets.map((t) => t.path.split('.')[0]))]

  return (
    <div className={`${styles.token} ${changed ? styles.changed : ''}`}>
      <div className={styles.tokenHead}>
        <span className={styles.tokenName} title={`${cssName(path)}${token.$description ? `\n${token.$description}` : ''}`}>{tokenName(path)} <small>{path}</small></span>
        {key !== '$value' && <span className={styles.note}>{key.replace(':', ', ')}</span>}
        {sizes.map((size) => <span key={size} className={styles.sizeBadge} title={`Has its own value on ${size}`}>{size}</span>)}
        {changed && <button type="button" className={styles.reset} onClick={() => onReset(path)} aria-label={`Reset ${tokenName(path)}`}>Reset</button>}
      </div>
      {type === 'color' && (
        <div className={styles.colorRow}>
          <ColorField label={tokenName(path)} value={resolved as string} token={alias} path={path} tokens={tokens} mode={mode} onEdit={(v) => onChange(path, v)} />
        </div>
      )}
      {canAlias && (
        <div className={styles.aliasLine}>
          <select
            className={type === 'color' ? styles.step : styles.select}
            aria-label={`${tokenName(path)} follows`}
            value={alias ?? CUSTOM}
            onChange={(e) => onChange(path, e.target.value === CUSTOM ? resolved : `{${e.target.value}}`)}
          >
            <option value={CUSTOM}>Custom</option>
            {targetGroups.map((g) => (
              <optgroup key={g} label={GROUP_NAMES[g] ?? human(g)}>
                {targets.filter((t) => t.path.startsWith(`${g}.`)).map((t) => <option key={t.path} value={t.path}>{tokenName(t.path)}</option>)}
              </optgroup>
            ))}
          </select>
          {alias && type !== 'color' && <span className={styles.resolved}>{valueName(resolved)}</span>}
        </div>
      )}
      {!alias && type !== 'color' && <ValueEditor path={path} type={type} value={resolved} tokens={tokens} mode={mode} onChange={(v) => onChange(path, v)} />}
      {mode.size && mode.size !== 'desktop' && (
        <label className={styles.sizeOnly}>
          <input type="checkbox" checked={here} onChange={(e) => onSizeOnly(path, e.target.checked)} />
          Only {mode.size}s
        </label>
      )}
    </div>
  )
}
