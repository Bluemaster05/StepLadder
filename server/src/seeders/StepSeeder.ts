import { Seeder } from "@mikro-orm/seeder";
import { Step } from "../steps/entities/step.entity";
import { Dictionary, EntityManager } from "@mikro-orm/core";

export class StepSeeder extends Seeder {
    async run(em: EntityManager, context: Dictionary) {
        context.step = em.create(Step, {
            points: 10,
            assignment: context.assignment,
            submissionType: context.codeSubmissionType,
            gradingType: context.autoGradingType,
            order: 1,
            max_attempts: 3,
        });
        context.step2 = em.create(Step, {
            points: 20,
            assignment: context.assignmentTwo,
            submissionType: context.codeSubmissionType,
            gradingType: context.autoGradingType,
            order: 2,
            max_attempts: 3,
        });
        context.step3 = em.create(Step, {
            points: 30,
            assignment: context.assignmentThree,
            submissionType: context.codeSubmissionType,
            gradingType: context.autoGradingType,
            order: 3,
            max_attempts: 3,
        });
        em.persist(context.step);
        em.persist(context.step2);
        em.persist(context.step3);
    }
}