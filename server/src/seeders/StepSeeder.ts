import { Seeder } from '@mikro-orm/seeder';
import { Step } from '../steps/entities/step.entity';
import { Dictionary, EntityManager } from '@mikro-orm/core';
import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';

export class StepSeeder extends Seeder {
  async run(em: EntityManager, context: Dictionary) {
    // Assignment 1 - SEQUENTIAL mode, 4 steps with different completion criteria
    context.step = em.create(Step, {
      points: 10,
      assignment: context.assignment,
      submissionType: context.codeSubmissionType,
      gradingType: context.autoGradingType,
      order: 1,
      max_attempts: 3,
      completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
    });
    context.step2 = em.create(Step, {
      points: 20,
      assignment: context.assignment,
      submissionType: context.codeSubmissionType,
      gradingType: context.autoGradingType,
      order: 2,
      max_attempts: null, // unlimited, to test alongside step 1's limit
      completionCriterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
    });
    context.step3 = em.create(Step, {
      points: 30,
      assignment: context.assignment,
      submissionType: context.codeSubmissionType,
      gradingType: context.autoGradingType,
      order: 3,
      max_attempts: 10,
      completionCriterion: StepCompletionCriterionEnum.ATTEMPT_THRESHOLD,
      unlockedAttempts: 3,
    });
    context.step4 = em.create(Step, {
      points: 40,
      assignment: context.assignment,
      submissionType: context.codeSubmissionType,
      gradingType: context.autoGradingType,
      order: 4,
      max_attempts: 5,
      completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
    });
    // Assignment 2 - FREE mode, 1 step
    context.step5 = em.create(Step, {
      points: 20,
      assignment: context.assignmentTwo,
      submissionType: context.codeSubmissionType,
      gradingType: context.autoGradingType,
      order: 1,
      max_attempts: 3,
      completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
    });
    // Assignment 3 - FREE mode, 1 step
    context.step6 = em.create(Step, {
      points: 30,
      assignment: context.assignmentThree,
      submissionType: context.codeSubmissionType,
      gradingType: context.autoGradingType,
      order: 1,
      max_attempts: 3,
      completionCriterion: StepCompletionCriterionEnum.ATTEMPT_THRESHOLD,
      unlockedAttempts: 2,
    });
    // Assignment 4 - SEQUENTIAL mode, all steps require MANUAL_CHECKOFF (TA approval)
    context.step7 = em.create(Step, {
      points: 10,
      assignment: context.assignmentFour,
      submissionType: context.codeSubmissionType,
      gradingType: context.checkoffGradingType,
      order: 1,
      max_attempts: 5,
      completionCriterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
    });
    context.step8 = em.create(Step, {
      points: 20,
      assignment: context.assignmentFour,
      submissionType: context.codeSubmissionType,
      gradingType: context.checkoffGradingType,
      order: 2,
      max_attempts: 5,
      completionCriterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
    });
    context.step9 = em.create(Step, {
      points: 30,
      assignment: context.assignmentFour,
      submissionType: context.codeSubmissionType,
      gradingType: context.checkoffGradingType,
      order: 3,
      max_attempts: 5,
      completionCriterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
    });
    context.step10 = em.create(Step, {
      points: 40,
      assignment: context.assignmentFour,
      submissionType: context.codeSubmissionType,
      gradingType: context.checkoffGradingType,
      order: 4,
      max_attempts: 5,
      completionCriterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
    });
    em.persist(context.step);
    em.persist(context.step2);
    em.persist(context.step3);
    em.persist(context.step4);
    em.persist(context.step5);
    em.persist(context.step6);
    em.persist(context.step7);
    em.persist(context.step8);
    em.persist(context.step9);
    em.persist(context.step10);
  }
}
