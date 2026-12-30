import { NetworkAccessEnum } from './enums/networkAccess.enum';
import { StudentNetworkEnum } from './enums/studentNetwork.enum';
import { DEFAULT_GRADER_IMAGE } from './graderImageCatalog';

export {
  APPROVED_GRADER_IMAGES,
  DEFAULT_GRADER_IMAGE,
  GRADER_IMAGE_CATALOG,
  type ApprovedGraderImage,
} from './graderImageCatalog';

/** The isolation settings of a config that doesn't have any saved. */
export const DEFAULT_ISOLATION_SETTINGS = {
  shareSubmission: false,
  studentNetwork: StudentNetworkEnum.NONE,
  studentMemoryMb: 512,
} as const;

/**
 * The app-wide default config's initial values: exactly how grading worked before
 * configs existed, so existing graders keep working unchanged.
 */
export const BUILT_IN_GRADER_CONFIG = {
  name: 'App default',
  description:
    'Used by every autograded step that does not choose its own config.',
  image: DEFAULT_GRADER_IMAGE,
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
  recordActivity: false,
  recordFileOpens: false,
  allowDocker: false,
  dockerImages: null,
  ...DEFAULT_ISOLATION_SETTINGS,
} as const;

/** Initial platform-wide caps; platform admins can change them. */
export const DEFAULT_PLATFORM_LIMITS = {
  maxGraderTimeoutSeconds: 600,
  maxGraderMemoryMb: 2048,
  maxUploadMb: 500,
  // Safe defaults for a small server (e.g. 2 vCPU / 4 GB RAM); admins can raise them
  gradingConcurrency: 1,
  sandboxConcurrency: 1,
  graderCpuLimit: 1,
  maxSandboxSessions: 2,
} as const;

/** A new step's upload limit; the teacher can change it, up to the platform maximum. */
export const DEFAULT_STEP_MAX_UPLOAD_MB = 50;
