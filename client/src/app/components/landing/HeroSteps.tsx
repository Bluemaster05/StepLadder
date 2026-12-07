import styles from "./landing.module.css";

const LAB_STEPS = [
  { number: "1", title: "Parse input stream", score: "5/5", state: "done" as const },
  { number: "2", title: "Filter prime numbers", score: "10/10", state: "active" as const },
  { number: "3", title: "Edge cases and timing", score: "Next", state: "upcoming" as const },
];

const TEST_CHECKS = [
  { name: "handles_empty_input", duration: "12 ms" },
  { name: "filters_10k_integers", duration: "38 ms" },
  { name: "preserves_input_order", duration: "9 ms" },
  { name: "rejects_negative_bounds", duration: "6 ms" },
];

/** Concrete lab-step visual showing Stepladder's stepped workflow and isolated Docker autograding. */
export default function HeroSteps() {
  return (
    <div
      className={styles.heroVisual}
      role="img"
      aria-label="Example lab step in Stepladder showing step progression and four passing Docker autograder checks"
    >
      <div className={styles.labTop}>
        <span className={styles.labCourse}>CS 101 · Lab 9</span>
        <span className={styles.labMeta}>Step 2 of 3</span>
      </div>

      <ol className={styles.labRail}>
        {LAB_STEPS.map((step) => (
          <li
            key={step.number}
            className={`${styles.labStep} ${
              step.state === "active"
                ? styles.labStepActive
                : step.state === "done"
                  ? styles.labStepDone
                  : ""
            }`}
          >
            <span className={styles.labStepIndex}>{step.number}</span>
            <span className={styles.labStepTitle}>{step.title}</span>
            <span className={styles.labStepScore}>{step.score}</span>
          </li>
        ))}
      </ol>

      <div className={styles.labOutput}>
        <div className={styles.labOutputHead}>
          <span className={styles.labOutputTitle}>Attempt 2 · Highest grade kept</span>
          <span className={styles.labPassTag}>4/4 passed</span>
        </div>

        <ul className={styles.checkList}>
          {TEST_CHECKS.map((check) => (
            <li key={check.name} className={styles.checkRow}>
              <svg
                className={styles.checkIcon}
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span className={styles.checkName}>{check.name}</span>
              <span className={styles.checkTime}>{check.duration}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className={styles.labFooter}>
        <span className={styles.labSandbox}>Isolated container · Network off · 256 MB</span>
        <span className={styles.labFinalScore}>
          10<span className={styles.labFinalTotal}>/10</span>
        </span>
      </div>
    </div>
  );
}
