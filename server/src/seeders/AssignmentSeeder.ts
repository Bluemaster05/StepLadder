import { Dictionary, EntityManager } from '@mikro-orm/core';
import { Seeder } from '@mikro-orm/seeder';
import { Assignment } from '../assignments/entities/assignment.entity';
import { StepProgressionModeEnum } from '../steps/enums/stepProgressionMode.enum';

export class AssignmentSeeder extends Seeder {
  async run(em: EntityManager, context: Dictionary) {
    context.assignment = em.create(Assignment, {
      title: 'Assignment 1',
      course: context.webServicesCourse,
      visableToStudents: true,
      stepProgressionMode: StepProgressionModeEnum.SEQUENTIAL,
    });
    context.assignmentTwo = em.create(Assignment, {
      title: 'Assignment 2',
      course: context.webServicesCourse,
      visableToStudents: false,
      stepProgressionMode: StepProgressionModeEnum.FREE,
    });
    context.assignmentThree = em.create(Assignment, {
      title: 'No Membership',
      course: context.emptyCourse,
      visableToStudents: true,
      stepProgressionMode: StepProgressionModeEnum.FREE,
    });
    // Assignment 4 - SEQUENTIAL mode, all steps use MANUAL_CHECKOFF (TA approval required)
    context.assignmentFour = em.create(Assignment, {
      title: 'Assignment 4 - Checkoff',
      course: context.webServicesCourse,
      visableToStudents: true,
      stepProgressionMode: StepProgressionModeEnum.SEQUENTIAL,
    });
    em.persist(context.assignment);
    em.persist(context.assignmentTwo);
    em.persist(context.assignmentThree);
    em.persist(context.assignmentFour);
  }
}
