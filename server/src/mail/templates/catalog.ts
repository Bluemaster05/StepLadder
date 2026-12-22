import type { EmailMessage, EmailTemplate } from '../emailMessage';

export type EmailGroup = 'Account' | 'Notifications' | 'Admin';

/** What the admin Email page says about one email, and the made-up data it previews with. */
export interface EmailTemplateInfo {
  template: EmailTemplate;
  name: string;
  group: EmailGroup;
  /** Who gets it */
  sentTo: string;
  /** What makes the app send it */
  sentWhen: string;
  /** Whether people can turn it off on their Settings page */
  canTurnOff: boolean;
  /** A message with sample data, for the preview */
  sample: EmailMessage;
}

const site = 'https://labs.example.edu';
const settingsLink = `${site}/settings`;
const inTwoHours = () =>
  new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

/** Every email the app sends, in the order the Email page lists them. */
export function emailCatalog(): EmailTemplateInfo[] {
  return [
    {
      template: 'verify-email',
      name: 'Verify email',
      group: 'Account',
      sentTo: 'Anyone who signs up, or whose email an admin changes',
      sentWhen:
        'Right after sign-up, and when they ask for a new link. The link works for 48 hours.',
      canTurnOff: false,
      sample: {
        template: 'verify-email',
        to: 'ada@example.edu',
        data: {
          firstName: 'Ada',
          link: `${site}/verify-email?token=sample`,
        },
      },
    },
    {
      template: 'reset-password',
      name: 'Reset password',
      group: 'Account',
      sentTo: 'Anyone who uses "Forgot password"',
      sentWhen: 'When they ask for it. The link works for 1 hour.',
      canTurnOff: false,
      sample: {
        template: 'reset-password',
        to: 'ada@example.edu',
        data: {
          firstName: 'Ada',
          link: `${site}/reset-password?token=sample`,
        },
      },
    },
    {
      template: 'set-password',
      name: 'Welcome: choose a password',
      group: 'Account',
      sentTo: 'People an admin makes an account for without a password',
      sentWhen:
        'When the account is created on the Users page. The link works for 7 days.',
      canTurnOff: false,
      sample: {
        template: 'set-password',
        to: 'alan@example.edu',
        data: {
          firstName: 'Alan',
          link: `${site}/reset-password?token=sample&welcome=1`,
          invitedBy: 'Grace Hopper',
          roleLabel: 'teacher',
        },
      },
    },
    {
      template: 'confirm-email-change',
      name: 'Confirm new email',
      group: 'Account',
      sentTo: 'The new address, when someone changes their email in Settings',
      sentWhen: 'When they ask for the change. The link works for 24 hours.',
      canTurnOff: false,
      sample: {
        template: 'confirm-email-change',
        to: 'ada.new@example.edu',
        data: {
          firstName: 'Ada',
          newEmail: 'ada.new@example.edu',
          link: `${site}/confirm-email?token=sample`,
        },
      },
    },
    {
      template: 'email-change-requested',
      name: 'Email change requested',
      group: 'Account',
      sentTo: 'The old address, when someone changes their email',
      sentWhen:
        'At the same time as "Confirm new email", in case someone else asked for it.',
      canTurnOff: false,
      sample: {
        template: 'email-change-requested',
        to: 'ada@example.edu',
        data: { firstName: 'Ada', newEmail: 'ada.new@example.edu' },
      },
    },
    {
      template: 'course-invite',
      name: 'Course invite',
      group: 'Account',
      sentTo: 'Emails a teacher invites to a course that have no account yet',
      sentWhen:
        "When the teacher invites them from the course's Students page.",
      canTurnOff: false,
      sample: {
        template: 'course-invite',
        to: 'new.student@example.edu',
        data: {
          courseTitle: 'CS 101: Web Services',
          invitedBy: 'Dakota Teacher',
          link: `${site}/register?email=new.student%40example.edu`,
        },
      },
    },
    {
      template: 'due-reminder',
      name: 'Due date reminder',
      group: 'Notifications',
      sentTo: "Students who haven't finished an assignment",
      sentWhen:
        'Once, within a day of the due date. Checked every hour by the "Send due date reminders" job.',
      canTurnOff: true,
      sample: {
        template: 'due-reminder',
        to: 'ada@example.edu',
        data: {
          firstName: 'Ada',
          assignmentTitle: 'Lab 3: REST APIs',
          courseTitle: 'CS 101: Web Services',
          dueAt: inTwoHours(),
          link: `${site}/student/courses/1/assignments/3`,
          settingsLink,
        },
      },
    },
    {
      template: 'grade-posted',
      name: 'Grades and feedback',
      group: 'Notifications',
      sentTo: 'The student who turned in the work',
      sentWhen:
        'When a teacher or TA grades, checks off or leaves feedback on a submission.',
      canTurnOff: true,
      sample: {
        template: 'grade-posted',
        to: 'ada@example.edu',
        data: {
          firstName: 'Ada',
          assignmentTitle: 'Lab 3: REST APIs',
          stepTitle: 'Write the endpoints',
          courseTitle: 'CS 101: Web Services',
          grade: 8,
          points: 10,
          hasFeedback: true,
          link: `${site}/student/courses/1/assignments/3`,
          settingsLink,
        },
      },
    },
    {
      template: 'grading-digest',
      name: 'Grading summary',
      group: 'Notifications',
      sentTo: 'Teachers and TAs with submissions waiting to be graded',
      sentWhen:
        'Each morning at 7 AM, only on days something is waiting ("Send grading summary" job).',
      canTurnOff: true,
      sample: {
        template: 'grading-digest',
        to: 'dakota@example.edu',
        data: {
          firstName: 'Dakota',
          courses: [
            {
              title: 'CS 101: Web Services',
              awaitingReview: 4,
              link: `${site}/teacher/courses/1`,
            },
            {
              title: 'CS 210: Data Structures',
              awaitingReview: 1,
              link: `${site}/ta/courses/2`,
            },
          ],
          settingsLink,
        },
      },
    },
    {
      template: 'job-failed',
      name: 'Failed platform job',
      group: 'Admin',
      sentTo: 'Platform admins',
      sentWhen: 'When a scheduled platform job fails.',
      canTurnOff: true,
      sample: {
        template: 'job-failed',
        to: 'pat@example.edu',
        data: {
          firstName: 'Pat',
          jobName: 'Delete old logs',
          error:
            'Error: connect ECONNREFUSED 127.0.0.1:5432\n    at TCPConnectWrap.afterConnect (node:net:1611:16)',
          link: `${site}/teacher/jobs/prune-old-logs`,
          settingsLink,
        },
      },
    },
    {
      template: 'test-email',
      name: 'Test email',
      group: 'Admin',
      sentTo: 'Any address an admin types on this page',
      sentWhen: 'When an admin uses "Send test email" here.',
      canTurnOff: false,
      sample: {
        template: 'test-email',
        to: 'pat@example.edu',
        data: { sentBy: 'Pat Admin' },
      },
    },
  ];
}
