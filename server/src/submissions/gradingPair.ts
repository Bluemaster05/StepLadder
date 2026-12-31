import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import { StudentNetworkEnum } from '../grader-configs/enums/studentNetwork.enum';
import { DEFAULT_ISOLATION_SETTINGS } from '../grader-configs/graderConfigDefaults';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { stackOf } from '../logging/stackOf';
import {
  type ContainerOptions,
  getDocker,
  GRADER_SOCKET_DIR,
  GradingContainer,
  type RunImage,
  SOCKET_NAME,
} from './dockerRunner';
import { writeImports } from './graderTools';
import type { JobFiles } from './prepareWorkspace';
import { submissionCommand } from './submissionScripts';

const logger = new Logger('GradingPair');

/** On every volume made here, to find ones that couldn't be removed at the time. */
export const GRADING_VOLUME_LABEL = 'stepladder.grading-volume';
// A pair's volume exists for a moment before its containers do, so new ones are left alone
const UNUSED_VOLUME_GRACE_MS = 10 * 60_000;
const COMMAND_FILE_NAME = 'submission';
const IMPORTS_FOLDER_NAME = 'imports';

export interface GradingPairInput {
  /** From prepareWorkspace / prepareJobFiles with `isolated` on. */
  files: JobFiles;
  config: ResolvedGraderConfig;
  /** The image the grader runs in: a grader, setup or platform image. */
  graderImage: RunImage;
  /**
   * The setup or platform image. Never a grader image: students could read the tests
   * built into it.
   */
  studentImage: RunImage;
  /** Both containers get these. */
  container?: Pick<ContainerOptions, 'labels' | 'lifetimeSeconds'>;
}

/**
 * One grading run in two containers, so nothing a student's program does can reach the
 * grader, its tests or its results.
 *
 * - `grader` has the tests and writes the results. It isn't given the submission, except a
 *   text answer, which is only data, or when the config shares the submission.
 * - `student` has the submission. The grader runs things there with the `submission` command,
 *   and gets back only output, exit codes and files it asks for.
 *
 * All they share is a socket, on an in-memory volume of their own that the student user
 * can't open, and the network if the grader asked for that. A grader that uses Docker runs
 * under Sysbox with a daemon of its own; the student container is the same either way.
 */
export class GradingPair {
  private constructor(
    readonly grader: GradingContainer,
    readonly student: GradingContainer,
    private readonly volume: string,
  ) {}

  static async start(input: GradingPairInput): Promise<GradingPair> {
    const { files, config } = input;
    if (input.studentImage.graderBaked) {
      throw new Error(
        'A student container cannot use an image with the grader',
      );
    }

    const commandFile = path.join(files.jobDir, COMMAND_FILE_NAME);
    await fs.writeFile(
      commandFile,
      submissionCommand(`${GRADER_SOCKET_DIR}/${SOCKET_NAME}`),
    );
    // Separately, since the umask applies to a new file's mode
    await fs.chmod(commandFile, 0o755);
    const importsDir = path.join(files.jobDir, IMPORTS_FOLDER_NAME);
    await writeImports(importsDir);

    const volume = await createSocketVolume();
    let grader: GradingContainer | undefined;
    let student: GradingContainer | undefined;
    try {
      // First, since the student container may join its network
      grader = await GradingContainer.start(
        config.shareSubmission
          ? files
          : { ...files, studentZip: null, studentFile: null },
        config,
        input.graderImage,
        {
          ...input.container,
          pair: {
            role: 'grader',
            socketVolume: volume,
            commandFile,
            importsDir,
          },
        },
      );
      student = await GradingContainer.start(
        files,
        {
          ...config,
          memoryMb:
            config.studentMemoryMb ??
            DEFAULT_ISOLATION_SETTINGS.studentMemoryMb,
          networkAccess: NetworkAccessEnum.NONE,
          recordActivity: false,
          // Docker is the grader's alone: whoever controls a daemon controls its container
          allowDocker: false,
          dockerImages: null,
        },
        input.studentImage,
        {
          ...input.container,
          pair: {
            role: 'student',
            socketVolume: volume,
            networkFrom:
              config.studentNetwork === StudentNetworkEnum.GRADER
                ? grader.id
                : null,
          },
        },
      );
      return new GradingPair(grader, student, volume);
    } catch (err) {
      await removeAll([student, grader], volume);
      throw err;
    }
  }

  /** Lay out both workspaces. Throws a GradingError the student can read. */
  async prepare(): Promise<void> {
    await Promise.all([this.prepareStudent(), this.grader.prepare()]);
  }

  /** Put both workspaces back as they were before the grader first ran. */
  async reset(): Promise<void> {
    await this.student.restart();
    await Promise.all([this.prepareStudent(), this.grader.resetWorkspace()]);
  }

  /** What Docker can't remove now is left to the clean-up of stopped containers and volumes. */
  async remove(): Promise<void> {
    await removeAll([this.student, this.grader], this.volume);
  }

  private async prepareStudent(): Promise<void> {
    await this.student.waitForHelper();
    await this.student.prepare();
  }
}

/** A volume in memory, which both containers can hold a socket on. */
async function createSocketVolume(): Promise<string> {
  const name = `stepladder-submission-${randomUUID()}`;
  await getDocker().createVolume({
    Name: name,
    Driver: 'local',
    DriverOpts: {
      type: 'tmpfs',
      device: 'tmpfs',
      o: 'size=64k,mode=0755,nosuid,nodev,noexec',
    },
    Labels: { [GRADING_VOLUME_LABEL]: 'true' },
  });
  return name;
}

async function removeAll(
  containers: (GradingContainer | undefined)[],
  volume: string,
): Promise<void> {
  await Promise.all(
    containers
      .filter((container) => container !== undefined)
      .map((container) => container.remove()),
  );
  // Only once neither container uses it
  await getDocker()
    .getVolume(volume)
    .remove()
    .catch((err: unknown) => {
      logger.error(`Failed to remove grading volume ${volume}`, stackOf(err));
    });
}

/**
 * Remove volumes no container uses any more, e.g. after a crash. Returns how many.
 */
export async function removeUnusedGradingVolumes(
  now = Date.now(),
): Promise<number> {
  const { Volumes } = await getDocker().listVolumes({
    filters: { label: [GRADING_VOLUME_LABEL], dangling: ['true'] },
  });
  let removed = 0;
  for (const volume of Volumes ?? []) {
    const { CreatedAt } = volume as { CreatedAt?: string };
    // Unknown age counts as new
    const age = now - Date.parse(CreatedAt ?? '');
    if (!(age >= UNUSED_VOLUME_GRACE_MS)) continue;
    try {
      await getDocker().getVolume(volume.Name).remove();
      removed++;
    } catch (err) {
      logger.warn(
        `Failed to remove grading volume ${volume.Name}; trying again later: ${stackOf(err)}`,
      );
    }
  }
  return removed;
}
