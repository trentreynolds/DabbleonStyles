import type { ReactNode } from 'react'
import { Badge, NavBar, PROJECTS, ProjectCard } from './Pieces'
import styles from './preview.module.css'

const VARIANTS = [
  ['Primary', 'ds-button ds-button--primary'],
  ['Secondary', 'ds-button'],
  ['Ghost', 'ds-button ds-button--ghost'],
] as const

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <p className="eyebrow">{title}</p>
      {children}
    </section>
  )
}

export function ComponentsTab() {
  return (
    <main className={styles.sheet}>
      <Section title="Buttons">
        <div className={styles.buttonGrid}>
          <span />
          {['Default', 'Hover', 'Disabled'].map((s) => <span key={s} className={styles.colLabel}>{s}</span>)}
          {VARIANTS.map(([name, className]) => (
            <div key={name} className={styles.buttonRow}>
              <span className={styles.colLabel}>{name}</span>
              <button type="button" className={className}>Get a quote</button>
              <button type="button" className={className} data-state="hover">Get a quote</button>
              <button type="button" className={className} disabled>Get a quote</button>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Cards">
        <div className={styles.cards}>
          {PROJECTS.map((p) => <ProjectCard key={p.title} project={p} />)}
        </div>
      </Section>

      <Section title="Form">
        <form className={styles.form} onSubmit={(e) => e.preventDefault()}>
          <div className={styles.field}>
            <label htmlFor="name">Name</label>
            <input id="name" className="ds-input" placeholder="Who should we reply to?" />
          </div>
          <div className={styles.field}>
            <label htmlFor="email">Email, shown focused</label>
            <input id="email" className="ds-input" data-state="focus" defaultValue="hello@example.com" />
          </div>
          <div className={styles.field}>
            <label htmlFor="material">Material</label>
            <select id="material" className="ds-input">
              <option>Walnut</option>
              <option>Acrylic</option>
              <option>Slate</option>
            </select>
          </div>
          <label className={styles.check}>
            <input type="checkbox" defaultChecked /> Send me a proof before cutting
          </label>
        </form>
      </Section>

      <Section title="Nav bar">
        <div className={styles.navFrame}><NavBar /></div>
      </Section>

      <Section title="Badges">
        <div className={styles.row}>
          <Badge>Draft</Badge>
          <Badge tone="accent">Featured</Badge>
          <Badge tone="success">Delivered</Badge>
          <Badge tone="warning">Waiting</Badge>
          <Badge tone="danger">Overdue</Badge>
        </div>
      </Section>
    </main>
  )
}
