import type { GraderLimitsDto } from './types';
import styles from './grader-configs.module.css';

/** The platform limits as text, for platform viewers, who can't change them. */
export function PlatformLimitsFacts({ limits }: { limits: GraderLimitsDto }) {
  const groups: { title: string; facts: [string, string | number][] }[] = [
    {
      title: 'Runner capacity & CPU',
      facts: [
        ['Student grading concurrency', limits.gradingConcurrency],
        ['Playground run concurrency', limits.sandboxConcurrency],
        ['CPU limit per container', `${limits.graderCpuLimit} vCPU`],
        ['Playground shells open at once', limits.maxSandboxSessions],
      ],
    },
    {
      title: 'Grader & upload caps',
      facts: [
        ['Longest time limit', `${limits.maxGraderTimeoutSeconds} seconds`],
        ['Most memory', `${limits.maxGraderMemoryMb} MB`],
        ['Max upload size', `${limits.maxUploadMb} MB`],
      ],
    },
    {
      title: 'Image build caps',
      facts: [
        ['Longest image build', `${limits.maxBuildSeconds} seconds`],
        ['Image build memory', `${limits.maxBuildMemoryMb} MB`],
        ['Largest built image', `${limits.maxImageMb} MB`],
      ],
    },
    {
      title: 'Playground access',
      facts: [
        ['Playground shells', limits.sandboxShellEnabled ? 'On' : 'Off'],
        ['Coding agents', limits.agentAccessEnabled ? 'On' : 'Off'],
      ],
    },
  ];

  return (
    <div className={styles.limitsFacts}>
      {groups.map(({ title, facts }) => (
        <div key={title}>
          <h3 className={styles.limitsGroupTitle}>{title}</h3>
          <dl className={styles.limitsList}>
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}
