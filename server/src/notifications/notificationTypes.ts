import { userFeedbackEnabled } from '../user-feedback/userFeedbackEnabled';
import { hasRole, Role, type HasRoles } from '../users/enums/role.enum';

/** What a notification is about. Users turn each on or off in their settings. */
export enum NotificationType {
  /** Students: an assignment they haven't finished is due within a day */
  DUE_REMINDER = 'DUE_REMINDER',
  /** Students: a teacher or TA graded, checked off or left feedback on their work */
  GRADE_POSTED = 'GRADE_POSTED',
  /** Students: every step of an assignment has a grade */
  ASSIGNMENT_GRADED = 'ASSIGNMENT_GRADED',
  /** Students: an assignment opened */
  NEW_ASSIGNMENT = 'NEW_ASSIGNMENT',
  /** Students: a due date moved, or they were given an extension or extra attempts */
  DUE_DATE_CHANGED = 'DUE_DATE_CHANGED',
  /** Students and TAs: they were added to a course, or their role in one changed */
  COURSE_ADDED = 'COURSE_ADDED',
  /** Teachers and TAs: a daily count of submissions waiting to be graded */
  GRADING_DIGEST = 'GRADING_DIGEST',
  /** Teachers and TAs: a student's work couldn't be autograded. Teachers: it waits for the grader check */
  GRADING_FAILED = 'GRADING_FAILED',
  /** Platform admins: a platform job failed */
  JOB_FAILED = 'JOB_FAILED',
  /** Platform admins: someone sent feedback about StepLadder */
  USER_FEEDBACK = 'USER_FEEDBACK',
  /** Everyone: a password reset or email change was asked for. Can't be turned off */
  ACCOUNT_SECURITY = 'ACCOUNT_SECURITY',
}

/** Who a notification is for, worked out from their roles and course memberships */
export interface NotificationAudience extends HasRoles {
  /** Whether they are a TA in any course */
  isTeachingAssistant: boolean;
}

export interface NotificationTypeInfo {
  type: NotificationType;
  label: string;
  description: string;
  /** Whether it is emailed too. Every notification shows in the app */
  hasEmail: boolean;
  /** Whether it's on, in the app and by email, for someone who never changed it */
  defaultEnabled: boolean;
  /** Whether muting a course stops it, in the app and by email */
  mutedWithCourse: boolean;
  /** Whose settings list it. One that is in nobody's is always on */
  appliesTo: (audience: NotificationAudience) => boolean;
}

const isStudent = (a: NotificationAudience) => hasRole(a, Role.STUDENT);
const isGrader = (a: NotificationAudience) =>
  hasRole(a, Role.TEACHER) || a.isTeachingAssistant;

/** Every notification, in the order the settings page lists them. */
export const NOTIFICATION_TYPES: readonly NotificationTypeInfo[] = [
  {
    type: NotificationType.DUE_REMINDER,
    label: 'Due date reminders',
    description: '24 hours before an unfinished assignment is due.',
    hasEmail: true,
    defaultEnabled: true,
    mutedWithCourse: false,
    appliesTo: isStudent,
  },
  {
    type: NotificationType.GRADE_POSTED,
    label: 'Grades and feedback',
    description:
      'When an instructor or TA grades, checks off, or leaves feedback on your work.',
    hasEmail: true,
    defaultEnabled: true,
    mutedWithCourse: false,
    appliesTo: isStudent,
  },
  {
    type: NotificationType.ASSIGNMENT_GRADED,
    label: 'Assignment fully graded',
    description: 'When every step of an assignment has been graded.',
    hasEmail: true,
    defaultEnabled: true,
    mutedWithCourse: false,
    appliesTo: isStudent,
  },
  {
    type: NotificationType.NEW_ASSIGNMENT,
    label: 'New assignments',
    description: 'When an assignment opens in one of your courses.',
    hasEmail: false,
    defaultEnabled: true,
    mutedWithCourse: true,
    appliesTo: isStudent,
  },
  {
    type: NotificationType.DUE_DATE_CHANGED,
    label: 'Due date changes and extensions',
    description: 'When a due date changes or extra attempts are granted.',
    hasEmail: false,
    defaultEnabled: true,
    mutedWithCourse: true,
    appliesTo: isStudent,
  },
  {
    type: NotificationType.COURSE_ADDED,
    label: 'Course enrollment',
    description: 'When you are added to a course or your role changes.',
    hasEmail: false,
    defaultEnabled: true,
    mutedWithCourse: false,
    appliesTo: isStudent,
  },
  {
    type: NotificationType.GRADING_DIGEST,
    label: 'Grading summary',
    description: 'Daily morning summary of submissions awaiting grading.',
    hasEmail: true,
    defaultEnabled: true,
    mutedWithCourse: true,
    appliesTo: isGrader,
  },
  {
    type: NotificationType.GRADING_FAILED,
    label: 'Autograder errors',
    // COPY-AUDIT: claude-opus
    description:
      'When a submission fails to autograde or waits for the grader check, at most once per day per step.',
    hasEmail: false,
    defaultEnabled: true,
    mutedWithCourse: true,
    appliesTo: isGrader,
  },
  {
    type: NotificationType.JOB_FAILED,
    label: 'Failed platform jobs',
    description: 'When a scheduled platform job fails.',
    hasEmail: true,
    defaultEnabled: true,
    mutedWithCourse: false,
    appliesTo: (a) => hasRole(a, Role.PLATFORM_ADMIN),
  },
  {
    type: NotificationType.USER_FEEDBACK,
    label: 'User feedback',
    description: 'When someone submits feedback about StepLadder.',
    hasEmail: false,
    defaultEnabled: true,
    mutedWithCourse: false,
    appliesTo: (a) => userFeedbackEnabled() && hasRole(a, Role.PLATFORM_ADMIN),
  },
  {
    type: NotificationType.ACCOUNT_SECURITY,
    label: 'Account security',
    description: 'When a password reset or email change is requested.',
    hasEmail: true,
    defaultEnabled: true,
    mutedWithCourse: false,
    appliesTo: () => false,
  },
];

export function notificationTypeInfo(
  type: NotificationType,
): NotificationTypeInfo {
  const info = NOTIFICATION_TYPES.find((t) => t.type === type);
  if (!info) throw new Error(`Unknown notification type ${type}`);
  return info;
}
