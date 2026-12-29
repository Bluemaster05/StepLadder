import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';

/** What an in-app notification says. The course and any due date are shown next to it. */
export interface InAppText {
  title: string;
  body?: string;
}

const counted = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** The text of every in-app notification. */
export const inAppMessages = {
  dueReminder: (assignment: string): InAppText => ({
    title: `${assignment} is due soon`,
    body: 'You have incomplete steps.',
  }),

  gradePosted: (work: {
    step: string;
    assignment: string;
    grade: number | null;
    points: number | null;
    hasFeedback: boolean;
  }): InAppText => {
    const result =
      work.grade === null
        ? 'Checked off'
        : `Grade: ${work.grade}${work.points ? ` / ${work.points}` : ''}`;
    return {
      title: `${work.step} in ${work.assignment} was graded`,
      body: work.hasFeedback ? `${result}. New feedback added.` : result,
    };
  },

  assignmentGraded: (
    assignment: string,
    grade: number,
    points: number,
  ): InAppText => ({
    title: `${assignment} is fully graded`,
    body: `Total grade: ${grade} / ${points}`,
  }),

  gradeChanged: (work: string, grade: number, points: number): InAppText => ({
    title: `Your grade for ${work} was updated`,
    body: `New grade: ${grade} / ${points}`,
  }),

  newAssignment: (assignment: string): InAppText => ({
    title: `New assignment: ${assignment}`,
  }),

  dueDateChanged: (assignment: string): InAppText => ({
    title: `New due date for ${assignment}`,
  }),

  dueDateRemoved: (assignment: string): InAppText => ({
    title: `${assignment} no longer has a due date`,
  }),

  extraAttempts: (
    step: string,
    assignment: string,
    count: number,
  ): InAppText => ({
    title: `You have ${counted(count, 'extra attempt', 'extra attempts')}`,
    body: `${step} in ${assignment}`,
  }),

  courseAdded: (course: string, role: CourseMembershipRole): InAppText => ({
    title:
      role === CourseMembershipRole.TEACHING_ASSISTANT
        ? `You were added to ${course} as a TA`
        : `You were added to ${course}`,
  }),

  courseRoleChanged: (
    course: string,
    role: CourseMembershipRole,
  ): InAppText => ({
    title:
      role === CourseMembershipRole.TEACHING_ASSISTANT
        ? `You are now a TA in ${course}`
        : `You are now a student in ${course}`,
  }),

  gradingDigest: (
    courses: { title: string; awaitingReview: number }[],
  ): InAppText => {
    const total = courses.reduce((sum, c) => sum + c.awaitingReview, 0);
    return {
      title: `${counted(total, 'submission needs', 'submissions need')} grading`,
      body: courses.map((c) => `${c.title}: ${c.awaitingReview}`).join(', '),
    };
  },

  gradingFailed: (step: string, assignment: string): InAppText => ({
    title: `Autograder error on ${step}`,
    body: `A submission for ${assignment} could not be graded.`,
  }),

  jobFailed: (job: string, error: string): InAppText => ({
    title: `Platform job failed: ${job}`,
    body: error.split('\n')[0],
  }),

  userFeedback: (message: string): InAppText => ({
    title: 'New user feedback',
    body: message,
  }),

  passwordResetRequested: (): InAppText => ({
    title: 'Password reset requested',
    body: 'A reset link was sent to your email. If this was not you, no action is needed.',
  }),

  emailChangeRequested: (newEmail: string): InAppText => ({
    title: 'Email change requested',
    body: `A confirmation link was sent to ${newEmail}. If this was not you, change your password.`,
  }),
};
