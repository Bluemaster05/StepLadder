import { NETWORK_LABELS, type GraderConfigOption } from './types';
import styles from './grader-configs.module.css';

/** What a grader config runs with, for a tooltip where only its name shows. */
export function GraderConfigFacts({ config }: { config: GraderConfigOption }) {
  return (
    <dl className={styles.configFacts}>
      <dt>Image</dt>
      <dd>{config.image}</dd>
      <dt>Time limit</dt>
      <dd>{config.timeoutSeconds} seconds</dd>
      <dt>Memory limit</dt>
      <dd>{config.memoryMb} MB</dd>
      <dt>Network access</dt>
      <dd>{NETWORK_LABELS[config.networkAccess]}</dd>
    </dl>
  );
}
