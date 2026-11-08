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
    lines: ["Know what's due. Submit your code.", "Turn clear feedback into your next breakthrough."],
  },
  {
    title: "For educators",
    lines: ["Create labs, review submissions, and guide", "each student—all from a single workspace."],
  },
];

const PATH_STEPS = [
  {
    title: "Set the course",
    lines: ["Create a course and add your labs,", "or join the class you're learning with."],
  },
  {
    title: "Put ideas into practice",
    lines: ["Write, run, and submit code in a", "workspace built for your assignments."],
  },
  {
    title: "Keep getting better",
    lines: ["Review feedback, track your work,", "and take the next step with confidence."],
  },
];

const FAQS = [
  {
    question: "What is Stepladder?",
    answer:
      "A shared workspace for coding courses. Educators create labs and assignments; students submit code and follow their progress.",
  },
  {
    question: "Can I use it as a student or an educator?",
    answer:
      "Yes. Create an account to join courses as a student. Educator accounts are set up by a platform administrator.",
  },
  {
    question: "Where do I find assignments and feedback?",
    answer:
      "Your dashboard lists your courses and upcoming work. Open an assignment to see its steps, your submissions, and your feedback.",
  },
  {
    question: "How does Stepladder run my code?",
    answer:
      "Each submission runs in its own container with network access turned off, memory limits, and a strict timeout.",
  },
];

export function LandingView({ isSignedIn, signedInNav }: LandingViewProps) {
  const cta = isSignedIn
    ? { href: "/dashboard", label: "Go to dashboard" }
    : { href: "/register", label: "Create an account" };

  return (
    <div className={styles.pageContainer}>
      <Header variant="transparent" signedInNav={signedInNav} />
      <main>
        <section className={styles.heroSection}>
          <div className={`${styles.shell} ${styles.heroGrid}`}>
            <div className={styles.heroContent} id="hero-headline">
              <p className={styles.eyebrow}>A clearer path to better code</p>
              <h1 className={styles.headline}>
                <span className={styles.headlineLine}>Run and grade</span>{" "}
                <span className={styles.headlineLine}>code with confidence.</span>{" "}
                <span className={styles.headlineLine}>
                  One <span className={styles.headlineAccent}>step</span> at a time.
                </span>
              </h1>
              <p className={styles.lead}>
                A calmer workspace for coding courses. Bring labs, submissions, and feedback
                together—so the next step is always clear.
              </p>
              <PrimaryArrowLink href={cta.href}>{cta.label}</PrimaryArrowLink>
              <p className={styles.tagline}>For students. For educators. For what&apos;s next.</p>
            </div>
            <HeroSteps />
          </div>
        </section>

        <section className={`${styles.shell} ${styles.workspaceSection}`}>
          <div className={styles.splitHeading}>
            <div>
              <p className={styles.eyebrow}>01 / Your workspace</p>
              <h2 className={styles.heading}>
                Everything in view.
                <br />
                Nothing in your way.
              </h2>
            </div>
            <p className={styles.sideNote}>
              Courses, deadlines, and feedback, connected in one focused space. Less searching.
              More doing.
            </p>
          </div>
          <WorkspacePreview />
          <div className={styles.captions}>
            <p>Your courses</p>
            <p>Your deadlines</p>
            <p>Your next step</p>
          </div>
        </section>

        <section id="features" className={`${styles.shell} ${styles.audienceSection}`}>
          <p className={styles.eyebrow}>02 / Made for your side of the desk</p>
          <h2 className={styles.headingCompact}>One platform. A shared way forward.</h2>
          <div className={styles.audiences}>
            {AUDIENCES.map((audience, index) => (
              <div key={audience.title} className={styles.audience}>
                <span className={styles.audienceNumber}>0{index + 1}</span>
                <div>
                  <h3 className={styles.audienceTitle}>{audience.title}</h3>
                  {audience.lines.map((line) => (
                    <p key={line} className={styles.body}>
                      {line}
                    </p>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className={`${styles.shell} ${styles.pathSection}`}>
          <p className={styles.eyebrow}>03 / From first lab to next level</p>
          <h2 className={styles.headingCompact}>A little structure. A lot of possibility.</h2>
          <ol className={styles.pathSteps}>
            {PATH_STEPS.map((step, index) => (
              <li key={step.title} className={styles.pathStep}>
                <span className={styles.pathNumber}>0{index + 1}</span>
                <h3 className={styles.pathTitle}>{step.title}</h3>
                {step.lines.map((line) => (
                  <p key={line} className={styles.body}>
                    {line}
                  </p>
                ))}
              </li>
            ))}
          </ol>

          <div className={styles.safePanel}>
            <svg
              className={styles.shield}
              width="46"
              height="46"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3l7 3v5c0 4.6-2.9 8.4-7 10-4.1-1.6-7-5.4-7-10V6l7-3z" />
              <polyline points="9 12 11.2 14.2 15.2 9.8" />
            </svg>
            <div className={styles.safeCopy}>
              <h3 className={styles.safeTitle}>A safe place to try. And try again.</h3>
              <p className={styles.body}>
                Code runs in isolated containers, so experimentation stays part of learning.
              </p>
            </div>
            <p className={styles.safeNote}>
              Built in.
              <br />
              Not bolted on.
            </p>
          </div>
        </section>

        <section className={`${styles.shell} ${styles.faqSection}`}>
          <div>
            <p className={styles.eyebrow}>04 / A few good questions</p>
            <h2 className={styles.heading}>
              Before your
              <br />
              first step.
            </h2>
            <p className={styles.faqIntro}>A little clarity goes a long way.</p>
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
            <svg className={styles.finalArt} viewBox="540 1775 213 160" fill="none" aria-hidden="true">
              <line className={styles.artMark} x1="545" y1="1935" x2="648" y2="1775" />
              <line className={styles.artLine} x1="588" y1="1935" x2="690" y2="1775" />
              <line className={styles.artLine} x1="630" y1="1935" x2="738" y2="1775" />
              <line className={styles.artMark} x1="703" y1="1775" x2="703" y2="1935" />
            </svg>
            <div className={styles.finalCopy}>
              <p className={styles.eyebrow}>Your next chapter starts here</p>
              <h2 className={styles.finalHeading}>Take the next step.</h2>
              <p className={styles.body}>
                More focus. Less friction. A better place to learn and teach code.
              </p>
              <div className={styles.finalActions}>
                <PrimaryArrowLink href={cta.href}>{cta.label}</PrimaryArrowLink>
                {!isSignedIn && (
                  <p className={styles.haveAccount}>
                    Already have an account?{" "}
                    <Link href="/login" className={styles.textLink}>
                      Log in →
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
            <p className={styles.footerNote}>Small steps. Real progress.</p>
          </div>
          <p className={styles.footerNote}>© 2026 Stepladder</p>
          <div className={styles.footerLegal}>
            <span>Privacy</span>
            <span>Terms</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
