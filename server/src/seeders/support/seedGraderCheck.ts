import { createHash } from 'crypto';
import {
  type GraderCheck,
  graderFingerprint,
} from '../../grader-configs/graderCheck';
import type { GraderSettings } from '../../grader-configs/graderConfigValues';

/**
 * As if a teacher had run the grader check, so a seeded step grades each submission in a
 * container of its own. Only for seed graders written for that: `yarn seed:record` runs them
 * that way.
 */
export function seedGraderCheck(input: {
  graderZip: Buffer;
  graderFileName: string;
  buildCommand?: string | null;
  settings: GraderSettings;
  checkedAt: Date;
}): GraderCheck {
  const graderSha256 = createHash('sha256')
    .update(input.graderZip)
    .digest('hex');
  return {
    fingerprint: graderFingerprint(
      graderSha256,
      input.buildCommand,
      input.settings,
    ),
    graderSha256,
    graderFileName: input.graderFileName,
    passed: true,
    problems: [],
    notCovered: [],
    notCoveredCount: 0,
    // There is no playground run behind it
    runId: 0,
    sampleName: 'Correct answer',
    checkedAt: input.checkedAt.toISOString(),
    confirmation: null,
  };
}
