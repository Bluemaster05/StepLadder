import { Dictionary, EntityManager } from "@mikro-orm/core";
import { Seeder } from "@mikro-orm/seeder";
import { Assignment } from "../assignments/entities/assignment.entity";

export class AssignmentSeeder extends Seeder{
    async run(em: EntityManager, context: Dictionary) {
        context.assignment = em.create(Assignment, {
            title: 'Assignment 1',
            course: context.webServicesCourse,
            visableToStudents: true,
        });
        context.assignmentTwo = em.create(Assignment, {
            title: 'Assignment 2',
            course: context.webServicesCourse,
            visableToStudents: false,
        });
        context.assignmentThree = em.create(Assignment, {
            title: 'No Membership',
            course: context.emptyCourse,
            visableToStudents: true,
        });
        em.persist(context.assignment);
        em.persist(context.assignmentTwo);
        em.persist(context.assignmentThree);
    }
}