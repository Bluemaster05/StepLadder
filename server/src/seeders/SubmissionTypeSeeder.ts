import { Dictionary, EntityManager } from "@mikro-orm/core";
import { Seeder } from "@mikro-orm/seeder";
import { SubmissionType } from "../submission-type/entities/submission-type.entity";
import { SubmissionTypeEnum } from "../submission-type/enums/SubmissionType.enum";

export class SubmissionTypeSeeder extends Seeder {
    async run(em: EntityManager, context: Dictionary) {
        context.codeSubmissionType = em.create(SubmissionType, {
            type: SubmissionTypeEnum.NONE,
        });
        context.fileSubmissionType = em.create(SubmissionType, {
            type: SubmissionTypeEnum.FILE,
        });
        context.textSubmissionType = em.create(SubmissionType, {
            type: SubmissionTypeEnum.TEXT,
        });
        em.persist([context.codeSubmissionType, context.fileSubmissionType, context.textSubmissionType]);
    }
}