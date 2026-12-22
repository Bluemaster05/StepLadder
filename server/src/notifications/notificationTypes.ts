import { hasRole, Role, type HasRoles } from '../users/enums/role.enum';

/** The notification emails a user can turn on or off in their settings. */
export enum NotificationType {
  /** Students: an assignment they haven't finished is due within a day */
  DUE_REMINDER = 'DUE_REMINDER',
  /** Students: a teacher or TA graded, checked off or left feedback on their work */
  GRADE_POSTED = 'GRADE_POSTED',
  /** Teachers and TAs: a daily count of submissions waiting to be graded */
  GRADING_DIGEST = 'GRADING_DIGEST',
  /** Platform admins: a platform job failed */
  JOB_FAILED = 'JOB_FAILED',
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
  /** Whether it's on for someone who never changed it */
  defaultEnabled: boolean;
  appliesTo: (audience: NotificationAudience) => boolean;
}

const isStudent = (a: NotificationAudience) => hasRole(a, Role.STUDENT);

/** Every notification, in the order the settings page lists them. */
export const NOTIFICATION_TYPES: readonly NotificationTypeInfo[] = [
  {
    type: NotificationType.DUE_REMINDER,
    label: 'Due date reminders',
    description:
      "An email the day before an assignment is due, if you haven't finished it.",
    defaultEnabled: true,
    appliesTo: isStudent,
  },
  {
    type: NotificationType.GRADE_POSTED,
    label: 'Grades and feedback',
    description:
      'An email when a teacher or TA grades, checks off or leaves feedback on your work.',
    defaultEnabled: true,
    appliesTo: isStudent,
  },
  {
    type: NotificationType.GRADING_DIGEST,
    label: 'Grading summary',
    description:
      'A morning email listing how many submissions are waiting for you to grade, on days there are some.',
    defaultEnabled: true,
    appliesTo: (a) => hasRole(a, Role.TEACHER) || a.isTeachingAssistant,
  },
  {
    type: NotificationType.JOB_FAILED,
    label: 'Failed platform jobs',
    description: 'An email when a scheduled platform job fails.',
    defaultEnabled: true,
    appliesTo: (a) => hasRole(a, Role.PLATFORM_ADMIN),
  },
];

export function notificationTypeInfo(
  type: NotificationType,
): NotificationTypeInfo {
  const info = NOTIFICATION_TYPES.find((t) => t.type === type);
  if (!info) throw new Error(`Unknown notification type ${type}`);
  return info;
}
