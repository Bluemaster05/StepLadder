import styles from "./landing.module.css";

const OUTLINE_OFFSETS = [1, 2, 3, 4];
const STAIR_PATH = "M412 274 H466 V216 H525 V158 H582 V115";

export default function HeroSteps() {
  return (
    <div className={styles.heroArt} aria-hidden="true">
      <svg className={styles.heroSvg} viewBox="398 50 355 345" fill="none">
        {OUTLINE_OFFSETS.map((offset) => (
          <path
            key={offset}
            className={styles.artLine}
            d={STAIR_PATH}
            transform={`translate(${offset * 19} ${offset * 15})`}
          />
        ))}
        <line className={styles.artLine} x1="480" y1="395" x2="712" y2="50" />
        <line className={styles.artLine} x1="560" y1="395" x2="753" y2="108" />
        <line className={styles.artLine} x1="702.5" y1="50" x2="702.5" y2="395" />
        <line className={styles.artLine} x1="398" y1="355" x2="753" y2="355" />
        <line className={styles.artMark} x1="420" y1="393" x2="651" y2="50" />
        <path className={styles.artMark} d={STAIR_PATH} />
        <circle className={styles.artDot} cx="579" cy="158" r="2.5" />
        <circle className={styles.artDot} cx="702.5" cy="355" r="2.5" />
        <circle className={styles.artDot} cx="420" cy="393" r="2" />
      </svg>
      <p className={styles.artLabel}>
        01 / Keep moving forward
        <span className={styles.artRule} />
      </p>
      <div className={styles.nextStepCard}>
        <p className={styles.eyebrow}>Your next step</p>
        <p className={styles.nextStepTitle}>Lab 09 · Loops &amp; logic</p>
        <p className={styles.nextStepHint}>Continue where you left off →</p>
      </div>
    </div>
  );
}
