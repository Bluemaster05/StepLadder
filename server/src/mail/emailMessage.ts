/**
 * Every email the app sends, with the data its template needs. A message is queued as
 * plain JSON and turned into HTML when it is sent, so data holds no Date objects: times
 * are ISO strings.
 *
 * To add an email: add its template name and data here, then write it in
 * templates/ and list it in templates/index.ts.
 */
export interface EmailTemplateData {
  /** Proves the address belongs to the person who signed up */
  'verify-email': { firstName: string; link: string };
  /** Forgot password */
  'reset-password': { firstName: string; link: string };
  /** An admin made the account; the person picks their own password */
  'set-password': {
    firstName: string;
    link: string;
    invitedBy: string | null;
    roleLabel: string;
  };
  /** Sent to the new address when someone changes their own email */
  'confirm-email-change': { firstName: string; link: string; newEmail: string };
  /** Sent to the old address at the same time, in case someone else asked for the change */
  'email-change-requested': { firstName: string; newEmail: string };
  /** A teacher invited an email that has no account yet */
  'course-invite': {
    courseTitle: string;
    invitedBy: string | null;
    link: string;
  };
  /** Notification: an assignment the student hasn't finished is due soon */
  'due-reminder': {
    firstName: string;
    assignmentTitle: string;
    courseTitle: string;
    dueAt: string;
    link: string;
    settingsLink: string;
  };
  /** Notification: a teacher or TA graded, checked off or commented on a submission */
  'grade-posted': {
    firstName: string;
    assignmentTitle: string;
    stepTitle: string;
    courseTitle: string;
    /** null for a check-off step */
    grade: number | null;
    points: number | null;
    hasFeedback: boolean;
    link: string;
    settingsLink: string;
  };
  /** Notification: every step of an assignment has a grade. Sent once per assignment */
  'assignment-graded': {
    firstName: string;
    assignmentTitle: string;
    courseTitle: string;
    /** The assignment's grade: the teacher's override, else the steps' total */
    grade: number;
    points: number;
    /** In the assignment's order */
    steps: { title: string; grade: number | null; points: number }[];
    link: string;
    settingsLink: string;
  };
  /** Notification: daily list of submissions waiting on a teacher or TA */
  'grading-digest': {
    firstName: string;
    courses: { title: string; awaitingReview: number; link: string }[];
    settingsLink: string;
  };
  /** Sent from the admin Email page to check the mail server settings */
  'test-email': { sentBy: string | null };
  /** Notification: a platform job failed */
  'job-failed': {
    firstName: string;
    jobName: string;
    error: string;
    link: string;
    settingsLink: string;
  };
}

export type EmailTemplate = keyof EmailTemplateData;

export type EmailMessage = {
  [T in EmailTemplate]: { template: T; to: string; data: EmailTemplateData[T] };
}[EmailTemplate];

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}
