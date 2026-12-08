import { StairMark } from "./icons";
import styles from "./header.module.css";

export default function Wordmark({ animate = false }: { animate?: boolean }) {
  return (
    <span className={styles.wordmark}>
      <span className={styles.wordmarkIcon}>
        <StairMark size={24} animate={animate} />
      </span>
      stepladder
    </span>
  );
}
