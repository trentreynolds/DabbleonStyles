import type { CSSProperties } from 'react'
import styles from './preview.module.css'

const ROLES = ['display', 'h1', 'h2', 'h3', 'h4', 'body', 'small', 'caption'] as const
const SHORT = 'Sharp where it counts'
const LONG = 'A typeface earns its keep in the places nobody looks: the caption under a photograph, the second line of an address, the total at the foot of an invoice.'

function roleStyle(role: string, family: string): CSSProperties {
  return {
    fontFamily: family,
    fontSize: `var(--type-${role}-size)`,
    fontWeight: `var(--type-${role}-weight)`,
    lineHeight: `var(--type-${role}-line-height)`,
    letterSpacing: `var(--type-${role}-letter-spacing)`,
  }
}

export function TypeTab() {
  return (
    <main className={styles.sheet}>
      {ROLES.map((role) => {
        const text = ['body', 'small', 'caption'].includes(role) ? LONG : SHORT
        return (
          <section key={role} className={styles.typeRow}>
            <p className={styles.colLabel}>{role}</p>
            <div className={styles.typePair}>
              <div>
                <p className={styles.faceLabel}>As used</p>
                <p style={roleStyle(role, `var(--type-${role}-family)`)}>{text}</p>
              </div>
              <div>
                <p className={styles.faceLabel}>Sans</p>
                <p style={roleStyle(role, 'var(--font-ui)')}>{text}</p>
              </div>
              <div>
                <p className={styles.faceLabel}>Serif</p>
                <p style={roleStyle(role, 'var(--font-body)')}>{text}</p>
              </div>
            </div>
          </section>
        )
      })}
    </main>
  )
}
