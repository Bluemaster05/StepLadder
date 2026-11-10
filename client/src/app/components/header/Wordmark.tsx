import { StairMark } from "./icons";
import styles from "./header.module.css";

export default function Wordmark() {
  return (
    <span className={styles.wordmark}>
      <span className={styles.wordmarkIcon}>
        <StairMark size={24} />
      </span>
      stepladder
    </span>
  );
}
