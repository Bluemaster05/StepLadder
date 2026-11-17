import { EntityManager } from '@mikro-orm/core';
import * as os from 'os';
import * as path from 'path';
import {
  getGradingFilesDir,
  getLabRunDir,
  getLabSamplesDir,
} from '../common/functions/storagePaths';
import {
  getPlatformSettings,
  resolveGraderConfig,
  type ResolvedGraderConfig,
} from '../grader-configs/graderConfigStore';
import type { Lab } from '../labs/entities/lab.entity';
import type { LabSample } from '../labs/entities/lab-sample.entity';
import { LabSampleKindEnum } from '../labs/enums/labSampleKind.enum';
import type { StudentAnswer } from '../submissions/prepareWorkspace';

/** A lab's settings as a run uses them: platform caps applied, its build command added. */
export async function resolveLabConfig(
  em: EntityManager,
  lab: Lab,
): Promise<ResolvedGraderConfig> {
  return {
    ...resolveGraderConfig(
      {
        ...lab.settings,
        id: null,
        name: `Playground: ${lab.name}`,
        isSystemDefault: false,
      },
      await getPlatformSettings(em),
    ),
    buildCommand: lab.buildCommand?.trim() || null,
  };
}

/** The sample as the grader receives it. */
export function sampleAnswer(sample: LabSample, labId: number): StudentAnswer {
  if (sample.kind === LabSampleKindEnum.TEXT) {
    return { kind: 'text', content: sample.textContent ?? '' };
  }
  const hostPath = path.join(
    getLabSamplesDir(labId),
    path.basename(sample.fileName ?? ''),
  );
  return sample.kind === LabSampleKindEnum.ZIP
    ? { kind: 'zip', hostPath }
    : { kind: 'file', hostPath, name: sample.originalName ?? 'file' };
}

export function labGraderZip(graderFileName: string): string {
  return path.join(getGradingFilesDir(), path.basename(graderFileName));
}

/** A temp folder of the run's own for the grader's input files. */
export function labJobDir(runId: number): string {
  return path.join(os.tmpdir(), `lab-run-${runId}`);
}

export const LAB_ACTIVITY_LOG = 'activity.log.gz';

export function labActivityLog(runId: number) {
  return { dir: getLabRunDir(runId), fileName: LAB_ACTIVITY_LOG };
}
