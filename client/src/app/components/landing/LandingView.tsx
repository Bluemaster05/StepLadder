import Link from "next/link";
import Header from "../header/header";
import PrimaryArrowLink from "../header/PrimaryArrowLink";
import Wordmark from "../header/Wordmark";
import HeroSteps from "./HeroSteps";
import WorkspacePreview from "./WorkspacePreview";
import type { LandingViewProps } from "./types";
import styles from "./landing.module.css";

const AUDIENCES = [
  {
    title: "For students",
    description:
      "See upcoming deadlines, submit code or written answers step by step, and read feedback as soon as grading finishes.",
  },
  {
    title: "For educators",
    description:
      "Author multi-step labs, configure Docker autograders, coordinate TAs, and review submissions from one queue.",
  },
];

const PATH_STEPS = [
  {
    title: "Build the lab",
    description:
      "Create a course, break assignments into ordered steps, and attach a test suite or manual checkoff.",
  },
  {
    title: "Submit and run",
    description:
      "Students upload archives or write answers directly in each step while every attempt is recorded.",
  },
  {
    title: "Grade and review",
    description:
      "Autograders score submissions in isolated containers; instructors and TAs handle checkoffs and feedback.",
  },
];

const FAQS = [
  {
    question: "What is StepLadder?",
    answer:
      "A shared workspace for coding courses. Educators create multi-step labs and assignments; students submit code and follow their progress.",
  },
  {
    question: "Can I use it as a student or an educator?",
    answer:
      "Yes. Create an account to join courses as a student. Educator accounts are set up by a platform administrator.",
  },
  {
    question: "Where do I find assignments and feedback?",
    answer:
      "Your dashboard lists your courses and upcoming deadlines. Open an assignment to see its steps, your submissions, and instructor feedback.",
  },
  {
    question: "How does StepLadder run my code?",
    answer:
      "Your code is packed into a fresh container, tested against the assignment's grader without internet access, and cleaned up immediately after scoring.",
  },
];

export function LandingView({ isSignedIn, signedInNav }: LandingViewProps) {
  const cta = isSignedIn
    ? { href: "/dashboard", label: "Go to dashboard" }
    : { href: "/register", label: "Create an account" };

  return (
    <div className={styles.pageContainer}>
      <Header variant="transparent" signedInNav={signedInNav} animateLogo />
      <main>
        <section className={styles.heroSection}>
          <div className={`${styles.shell} ${styles.heroGrid}`}>
            <div className={styles.heroContent} id="hero-headline">
              <p className={styles.eyebrow}>Coding course workspace</p>
              <h1 className={styles.headline}>
                <span className={styles.headlineLine}>Run and grade student code</span>{" "}
                <span className={styles.headlineLine}>
                  one <span className={styles.headlineAccent}>step</span> at a time
                </span>
              </h1>
              <p className={styles.lead}>
                Build multi-step programming labs with isolated Docker autograding, manual
                checkoffs, and clear submission history for every student.
              </p>
              <div className={styles.heroActions}>
                <PrimaryArrowLink href={cta.href}>{cta.label}</PrimaryArrowLink>
                {!isSignedIn && (
                  <Link href="/login" className={styles.secondaryLink}>
                    Log in
                  </Link>
                )}
              </div>
            </div>
            <HeroSteps />
          </div>
        </section>

        <section className={`${styles.shell} ${styles.workspaceSection}`}>
          <div className={styles.splitHeading}>
            <div>
              <p className={styles.eyebrow}>Workspace</p>
              <h2 className={styles.heading}>Courses, deadlines, and feedback in one view</h2>
            </div>
            <p className={styles.sideNote}>
              Students see upcoming deadlines and their highest-scoring attempt. Instructors track
              submissions and autograding runs from one place.
            </p>
          </div>
          <WorkspacePreview />
          <div className={styles.captions}>
            <p>Courses</p>
            <p>Upcoming deadlines</p>
            <p>Next step</p>
          </div>
        </section>

        <section id="features" className={`${styles.shell} ${styles.audienceSection}`}>
          <p className={styles.eyebrow}>Roles</p>
          <h2 className={styles.headingCompact}>Clear views for students and instructors</h2>
          <div className={styles.audiences}>
            {AUDIENCES.map((audience, index) => (
              <div key={audience.title} className={styles.audience}>
                <span className={styles.audienceNumber}>0{index + 1}</span>
                <div>
                  <h3 className={styles.audienceTitle}>{audience.title}</h3>
                  <p className={styles.body}>{audience.description}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className={`${styles.shell} ${styles.pathSection}`}>
          <p className={styles.eyebrow}>Workflow</p>
          <h2 className={styles.headingCompact}>From lab setup to final grade</h2>
          <ol className={styles.pathSteps}>
            {PATH_STEPS.map((step, index) => (
              <li key={step.title} className={styles.pathStep}>
                <span className={styles.pathNumber}>0{index + 1}</span>
                <h3 className={styles.pathTitle}>{step.title}</h3>
                <p className={styles.body}>{step.description}</p>
              </li>
            ))}
          </ol>

          <div className={styles.safePanel}>
            <svg
              className={styles.shield}
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3l7 3v5c0 4.6-2.9 8.4-7 10-4.1-1.6-7-5.4-7-10V6l7-3z" />
              <polyline points="9 12 11.2 14.2 15.2 9.8" />
            </svg>
            <div className={styles.safeCopy}>
              <h3 className={styles.safeTitle}>Isolated container execution</h3>
              <p className={styles.body}>
                Each submission runs in a sandboxed Docker container with no network access, capped
                memory, and a strict timeout.
              </p>
            </div>
            <p className={styles.safeNote}>No network · Memory capped</p>
          </div>
        </section>

        <section className={`${styles.shell} ${styles.faqSection}`}>
          <div>
            <p className={styles.eyebrow}>FAQ</p>
            <h2 className={styles.heading}>Common questions</h2>
          </div>
          <div className={styles.faqList}>
            {FAQS.map((faq, index) => (
              <details key={faq.question} className={styles.faqItem} open={index === 0}>
                <summary className={styles.faqQuestion}>{faq.question}</summary>
                <p className={styles.faqAnswer}>{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={styles.shell}>
          <div className={styles.finalCta}>
            <div className={styles.finalCopy}>
              <p className={styles.eyebrow}>Get started</p>
              <h2 className={styles.finalHeading}>Start your next course on StepLadder</h2>
              <p className={styles.body}>
                Sign in to open your classes or create a student account.
              </p>
              <div className={styles.finalActions}>
                <PrimaryArrowLink href={cta.href}>{cta.label}</PrimaryArrowLink>
                {!isSignedIn && (
                  <p className={styles.haveAccount}>
                    Already have an account?{" "}
                    <Link href="/login" className={styles.textLink}>
                      Log in
                    </Link>
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className={styles.shell}>
        <div className={styles.footer}>
          <div className={styles.footerGroup}>
            <Wordmark />
            <p className={styles.footerNote}>Coding courses, one step at a time</p>
          </div>
          <p className={styles.footerNote}>© 2026 StepLadder</p>
        </div>
      </footer>
    </div>
  );
}
