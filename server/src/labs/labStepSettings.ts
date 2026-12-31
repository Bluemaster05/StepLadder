import {
  normalizeGraderSettings,
  type GraderSettings,
} from '../grader-configs/graderConfigValues';

/** Each grader setting a step's config holds, with the label teachers see. */
const SETTING_LABELS: [keyof GraderSettings, string][] = [
  ['image', 'Image'],
  ['networkAccess', 'Network access'],
  ['timeoutSeconds', 'Time limit'],
  ['memoryMb', 'Memory limit'],
  ['setupCommand', 'Setup command'],
  ['command', 'Grader command'],
  ['workingDir', 'Working folder'],
  ['studentDir', 'Student folder'],
  ['graderDir', 'Grader folder'],
  ['inputFilePath', 'Input file'],
  ['outputFilePath', 'Output file'],
  ['reportFilePath', 'Report file'],
  ['textAnswerFileName', 'Text answer file name'],
  ['unwrapSingleFolder', 'Unwrap a single folder'],
  ['recordActivity', 'Record activity'],
  ['recordFileOpens', 'Record file opens'],
  ['allowDocker', 'Allow Docker'],
  ['dockerImages', 'Docker images'],
  // COPY-AUDIT: claude-opus
  ['shareSubmission', 'Share submission'],
  ['studentNetwork', 'Student network'],
  ['studentMemoryMb', 'Student memory limit'],
];

/**
 * The labels of the settings where a config grades differently from the lab, in the
 * order the config form shows them. Empty when a step on the config would grade like
 * the lab does.
 */
export function settingsDifferences(
  lab: GraderSettings,
  config: GraderSettings,
): string[] {
  const a = normalizeGraderSettings(lab);
  const b = normalizeGraderSettings(config);
  return SETTING_LABELS.filter(([key]) => a[key] !== b[key]).map(
    ([, label]) => label,
  );
}
