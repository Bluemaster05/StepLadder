import { Assignment } from '../../assignments/entities/assignment.entity';
import { Course } from '../../courses/entities/course.entity';
import { CourseMembershipRole } from '../../courses/enums/course-membership-role.enum';
import {
  coursePath,
  studentAssignmentPath,
} from '../../notifications/clientPaths';
import { inAppMessages } from '../../notifications/inAppMessages';
import { NotificationType } from '../../notifications/notificationTypes';
import { User } from '../../users/entities/user.entity';
import type { SeedBuilder } from '../support/SeedBuilder';

interface NotificationScene {
  course: Course;
  warmup: Assignment;
  api: Assignment;
  lab: Assignment;
  student: User;
  ta: User;
  dakota: User;
}

/** A student's, a TA's and a teacher's notifications in Web Services, some read already. */
export function seedNotifications(
  b: SeedBuilder,
  { course, warmup, api, lab, student, ta, dakota }: NotificationScene,
) {
  const open = (assignment: Assignment) => () =>
    studentAssignmentPath(course.id, assignment.id);

  b.notification(student, NotificationType.COURSE_ADDED, {
    ...inAppMessages.courseAdded(course.title, CourseMembershipRole.STUDENT),
    course,
    daysAgo: 40,
    isRead: true,
    link: () => coursePath('student', course.id),
  });
  b.notification(student, NotificationType.GRADE_POSTED, {
    ...inAppMessages.gradePosted({
      step: 'Five functions',
      assignment: warmup.title,
      grade: 10,
      points: 10,
      hasFeedback: true,
    }),
    course,
    daysAgo: 22,
    isRead: true,
    link: open(warmup),
  });
  b.notification(student, NotificationType.NEW_ASSIGNMENT, {
    ...inAppMessages.newAssignment(api.title),
    course,
    daysAgo: 6,
    isRead: true,
    dueAt: api.due_date,
    link: open(api),
  });
  b.notification(student, NotificationType.NEW_ASSIGNMENT, {
    ...inAppMessages.newAssignment(lab.title),
    course,
    daysAgo: 2,
    dueAt: lab.due_date,
    link: open(lab),
  });
  b.notification(student, NotificationType.DUE_DATE_CHANGED, {
    ...inAppMessages.dueDateChanged(api.title),
    course,
    daysAgo: 0.2,
    dueAt: api.due_date,
    link: open(api),
  });

  b.notification(ta, NotificationType.COURSE_ADDED, {
    ...inAppMessages.courseAdded(
      course.title,
      CourseMembershipRole.TEACHING_ASSISTANT,
    ),
    course,
    daysAgo: 40,
    isRead: true,
    link: () => coursePath('ta', course.id),
  });
  for (const [grader, section] of [
    [ta, 'ta'],
    [dakota, 'teacher'],
  ] as const) {
    b.notification(grader, NotificationType.GRADING_DIGEST, {
      ...inAppMessages.gradingDigest([
        { title: course.title, awaitingReview: 3 },
      ]),
      course,
      daysAgo: 0.3,
      link: () => coursePath(section, course.id),
    });
  }
}
