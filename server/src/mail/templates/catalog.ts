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
      sentTo: 'New users and users whose email was changed by an admin',
      sentWhen:
        'After sign-up or when a new verification link is requested. Link expires in 48 hours.',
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
      sentTo: 'Users who request a password reset',
      sentWhen: 'When requested via "Forgot password". Link expires in 1 hour.',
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
      sentTo: 'Users created by an admin without a password',
      sentWhen:
        'When the account is created on the Users page. Link expires in 7 days.',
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
      sentTo: 'The new address when a user updates their email in Settings',
      sentWhen: 'When an email change is requested. Link expires in 24 hours.',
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
      sentTo: 'The current address when a user updates their email',
      sentWhen: 'Sent alongside "Confirm new email" as a security notice.',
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
      sentTo: 'Invited email addresses without an existing account',
      sentWhen: 'When an instructor invites them from a course roster.',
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
      sentTo: 'Students with incomplete assignments',
      sentWhen:
        'Once within 24 hours of the due date (checked hourly by "Send due date reminders").',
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
      sentTo: 'Students whose submission was graded',
      sentWhen:
        'When an instructor or TA grades, checks off, or leaves feedback on a submission. Replaced by "Assignment fully graded" for the last ungraded step.',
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
      template: 'assignment-graded',
      name: 'Assignment fully graded',
      group: 'Notifications',
      sentTo: 'Students whose assignment is fully graded',
      sentWhen:
        'Once per assignment, when every step has been graded by an instructor, TA, or the autograder.',
      canTurnOff: true,
      sample: {
        template: 'assignment-graded',
        to: 'ada@example.edu',
        data: {
          firstName: 'Ada',
          assignmentTitle: 'Lab 3: REST APIs',
          courseTitle: 'CS 101: Web Services',
          grade: 27,
          points: 30,
          steps: [
            { title: 'Plan the routes', grade: 10, points: 10 },
            { title: 'Write the endpoints', grade: 8, points: 10 },
            { title: 'Write tests', grade: 9, points: 10 },
          ],
          link: `${site}/student/courses/1/assignments/3`,
          settingsLink,
        },
      },
    },
    {
      template: 'grading-digest',
      name: 'Grading summary',
      group: 'Notifications',
      sentTo: 'Instructors and TAs with submissions awaiting review',
      sentWhen:
        'Daily at 7 AM when submissions are awaiting review ("Send grading summary" job).',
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
      sentTo: 'Any recipient entered by an admin on the Email page',
      sentWhen: 'When an admin clicks "Send test email".',
      canTurnOff: false,
      sample: {
        template: 'test-email',
        to: 'pat@example.edu',
        data: { sentBy: 'Pat Admin' },
      },
    },
  ];
}
