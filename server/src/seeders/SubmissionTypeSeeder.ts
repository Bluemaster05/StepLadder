import { Dictionary, EntityManager } from '@mikro-orm/core';
import { Seeder } from '@mikro-orm/seeder';
import { SubmissionType } from '../submission-type/entities/submission-type.entity';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';

export class SubmissionTypeSeeder extends Seeder {
  async run(em: EntityManager, context: Dictionary) {
    context.noneSubmissionType = em.create(SubmissionType, {
      type: SubmissionTypeEnum.None,
    });
    context.fileUploadSubmissionType = em.create(SubmissionType, {
      type: SubmissionTypeEnum.FileUpload,
    });
    context.plainTextSubmissionType = em.create(SubmissionType, {
      type: SubmissionTypeEnum.PlainText,
    });
    context.richTextSubmissionType = em.create(SubmissionType, {
      type: SubmissionTypeEnum.RichText,
    });

    // Aliases for any existing seeders
    context.codeSubmissionType = context.noneSubmissionType;
    context.fileSubmissionType = context.fileUploadSubmissionType;
    context.textSubmissionType = context.plainTextSubmissionType;

    em.persist([
      context.noneSubmissionType,
      context.fileUploadSubmissionType,
      context.plainTextSubmissionType,
      context.richTextSubmissionType,
    ]);
  }
}
