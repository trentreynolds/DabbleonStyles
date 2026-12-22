import styles from './preview.module.css'

const LINKS = ['Work', 'Teaching', 'Podcasts', 'Contact']

export function NavBar() {
  return (
    <header className={`ds-nav ${styles.nav}`}>
      <a href="#" className={styles.wordmark}>Dabbleon</a>
      <nav aria-label="Sample">
        <ul>
          {LINKS.map((label, i) => (
            <li key={label}>
              <a href="#" aria-current={i === 0 ? 'page' : undefined}>{label}</a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  )
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'; children: string }) {
  return <span className={`ds-badge ${styles[tone]}`}>{children}</span>
}

export type Project = { title: string; text: string; tag: string; art: 'rings' | 'grid' | 'waves' }

export const PROJECTS: Project[] = [
  { title: 'Walnut signage', text: 'Engraved and hand-oiled signs for a small gallery in Santa Monica.', tag: 'Laser', art: 'rings' },
  { title: 'Acrylic lattice', text: 'A layered screen cut from two sheets with almost no waste.', tag: 'Fabrication', art: 'grid' },
  { title: 'Tide study', text: 'Contour lines from a week of tide tables, etched on slate.', tag: 'Artwork', art: 'waves' },
]

export function ProjectCard({ project }: { project: Project }) {
  return (
    <article className="ds-card">
      <Art kind={project.art} />
      <Badge tone="accent">{project.tag}</Badge>
      <h4 className={styles.cardTitle}>{project.title}</h4>
      <p className={styles.cardText}>{project.text}</p>
    </article>
  )
}

/** Drawn in token colors so the artwork moves with the theme too. */
export function Art({ kind }: { kind: Project['art'] }) {
  const steps = [0, 1, 2, 3, 4, 5, 6, 7]
  return (
    <svg className={styles.art} viewBox="0 0 320 180" role="img" aria-label="Sample artwork" preserveAspectRatio="xMidYMid slice">
      {kind === 'rings' && steps.map((i) => <circle key={i} cx="210" cy="96" r={14 + i * 22} />)}
      {kind === 'grid' && steps.map((i) => (
        <g key={i}>
          <path d={`M${i * 60 - 80} 0 l180 180`} />
          <path d={`M${i * 60 - 20} 0 l-180 180`} />
        </g>
      ))}
      {kind === 'waves' && steps.map((i) => (
        <path key={i} d={`M-10 ${20 + i * 22} q42 -${30 - i * 2} 84 0 t84 0 t84 0 t84 0`} />
      ))}
    </svg>
  )
}
