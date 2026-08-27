import { Dictionary, EntityManager } from "@mikro-orm/core";
import { Seeder } from "@mikro-orm/seeder";
import { Course } from "../courses/entities/course.entity";
import { Semester } from "../courses/enums/semester.enum";
import { CourseMembership } from "../courses/entities/course-membership.entity";
import { CourseMembershipRole } from "../courses/enums/course-membership-role.enum";

export class CourseSeeder extends Seeder {
    async run(em: EntityManager, context: Dictionary) {
        context.webServicesCourse = em.create(Course, {
            title: 'Web Services',
            semester: Semester.Fall,
            year: 2023,
            sequence_number: 465,
        });
        context.emptyCourse = em.create(Course, {
            title: 'Empty Course',
            semester: Semester.Fall,
            year: 2023,
            sequence_number: 466,
        });
        context.minimalCourse = em.create(Course, {
            title: 'Minimal Course',
        });
        em.persist(context.webServicesCourse);
        em.persist(context.emptyCourse);
        em.persist(context.minimalCourse);

        const courseMembers = [
            em.create(CourseMembership, {
                course: context.webServicesCourse,
                user: context.student,
                role: CourseMembershipRole.STUDENT,
            }),
            em.create(CourseMembership, {
                course: context.webServicesCourse,
                user: context.ta,
                role: CourseMembershipRole.TEACHING_ASSISTANT,
            }),
        ];
        em.persist(courseMembers);
    }
}