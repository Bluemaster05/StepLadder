import Header from "./components/header/header";
import styles from "./landing/landing.module.css";
import CubeLinesCanvas from "./landing/CubeLinesCanvas";

export default function Home() {
  return (
    <div className={styles.pageContainer}>
      <Header variant="transparent" />
      <main>
        <section className={styles.heroSection}>
          <CubeLinesCanvas />

          <div className={styles.heroContent} id="hero-headline">
            <h1 className={styles.headline}>
              <span className={styles.headlineLine}>Grade and run code</span>
              <span className={styles.headlineLine}>with confidence</span>
            </h1>
          </div>
        </section>

        <section id="features" className={styles.featuresSection}>
          <div className={styles.features}>
            <div className={styles.feature}>
              <h3>For Teachers</h3>
              <p>
                Create assignments with custom steps, upload grading code, and
                auto-grade submissions in isolated Docker containers.
              </p>
            </div>
            <div className={styles.feature}>
              <h3>For Students</h3>
              <p>
                Log into your classes, view assignments, write code in the
                browser, and submit your work with a single click.
              </p>
            </div>
            <div className={styles.feature}>
              <h3>Secure & Isolated</h3>
              <p>
                Every submission runs in its own container with network access
                disabled, memory limits, and a strict timeout.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}