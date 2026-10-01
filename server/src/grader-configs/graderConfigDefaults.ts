import { NetworkAccessEnum } from './enums/networkAccess.enum';

/** Images a grader config may use. Other languages can be added here later. */
export const APPROVED_GRADER_IMAGES = ['node:20-bullseye'] as const;

/**
 * The app-wide default config's initial values: exactly how grading worked before
 * configs existed, so existing graders keep working unchanged.
 */
export const BUILT_IN_GRADER_CONFIG = {
  name: 'App default',
  description:
    'Used by every autograded step that does not choose its own config.',
  image: APPROVED_GRADER_IMAGES[0],
  networkAccess: NetworkAccessEnum.NONE,
  timeoutSeconds: 200,
  memoryMb: 512,
  inputFilePath: 'teachers/assignment.json',
  outputFilePath: 'out/out.json',
  reportFilePath: null,
  studentDir: 'student',
  graderDir: 'teachers',
  textAnswerFileName: 'answer.txt',
  command: 'bash teachers/run.sh',
  workingDir: '.',
  unwrapSingleFolder: true,
} as const;

/** Initial platform-wide caps; platform admins can change them. */
export const DEFAULT_PLATFORM_GRADING_LIMITS = {
  maxGraderTimeoutSeconds: 600,
  maxGraderMemoryMb: 2048,
} as const;
