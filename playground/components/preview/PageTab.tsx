import { NavBar, PROJECTS, ProjectCard } from './Pieces'
import styles from './preview.module.css'

export function PageTab() {
  return (
    <div className={styles.page}>
      <NavBar />
      <main>
        <section className={styles.hero}>
          <p className="eyebrow">Studio work</p>
          <h1 className={styles.heroTitle}>Things made carefully, one at a time</h1>
          <p>Signs, screens and small objects, cut and finished by hand in Santa Monica.</p>
          <div className={styles.row}>
            <a href="#" className="ds-button ds-button--primary">Start a project</a>
            <a href="#" className="ds-button ds-button--ghost">See the work</a>
          </div>
        </section>

        <section className={styles.band}>
          <h2>Recent projects</h2>
          <div className={styles.cards}>
            {PROJECTS.map((p) => <ProjectCard key={p.title} project={p} />)}
          </div>
        </section>

        <section className={styles.prose}>
          <h2>How a piece gets made</h2>
          <p>
            Most jobs start with a drawing, and most drawings change once the material is on the bench. Walnut
            wants a slower pass than maple. Slate chips if you hurry the edges. We cut a test piece first, and
            you see it before anything is final.
          </p>
          <h3>Proofs before cutting</h3>
          <p>
            You get a photograph of the test cut with the <a href="#">measurements marked</a>. If something is
            off, this is the cheap moment to say so.
          </p>
        </section>
      </main>
      <footer className={styles.footer}>
        <p className={styles.wordmark}>Dabbleon</p>
        <p className={styles.footerText}>Santa Monica, California</p>
      </footer>
    </div>
  )
}
