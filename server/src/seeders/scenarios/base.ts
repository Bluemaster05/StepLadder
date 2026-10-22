import { EntityManager } from '@mikro-orm/core';
import { SubmissionType } from '../../submission-type/entities/submission-type.entity';
import { SubmissionTypeEnum } from '../../submission-type/enums/SubmissionType.enum';
import { GradingType } from '../../grading-type/entities/grading-type.entity';
import { GradingTypeEnum } from '../../grading-type/enums/gradingType.enum';
import { GraderConfig } from '../../grader-configs/entities/grader-config.entity';
import {
  getPlatformSettings,
  getSystemDefaultConfig,
} from '../../grader-configs/graderConfigStore';

export interface BaseData {
  submissionTypes: Map<SubmissionTypeEnum, SubmissionType>;
  gradingTypes: Map<GradingTypeEnum, GradingType>;
  defaultConfig: GraderConfig;
}

/**
 * The reference data the app needs to work: a row per submission and grading type,
 * the app-default grader config and the platform limits. Rows that already exist are
 * kept, so this is safe to run against a database that has real data.
 */
export async function seedBase(em: EntityManager): Promise<BaseData> {
  const submissionTypes = new Map<SubmissionTypeEnum, SubmissionType>();
  const existingSubmissionTypes = await em.find(SubmissionType, {});
  for (const type of Object.values(SubmissionTypeEnum)) {
    const entity =
      existingSubmissionTypes.find((t) => t.type === type) ??
      em.create(SubmissionType, { type });
    submissionTypes.set(type, entity);
  }

  const gradingTypes = new Map<GradingTypeEnum, GradingType>();
  const existingGradingTypes = await em.find(GradingType, {});
  for (const type of Object.values(GradingTypeEnum)) {
    const entity =
      existingGradingTypes.find((t) => t.type === type) ??
      em.create(GradingType, { type });
    gradingTypes.set(type, entity);
  }
  await em.flush();

  const defaultConfig = await getSystemDefaultConfig(em);
  await getPlatformSettings(em);
  return { submissionTypes, gradingTypes, defaultConfig };
}
