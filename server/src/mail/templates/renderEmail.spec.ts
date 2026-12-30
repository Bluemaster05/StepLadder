import { renderEmail } from '.';
import type { EmailMessage, EmailTemplate } from '../emailMessage';
import { emailCatalog } from './catalog';

const ctx = { timeZone: 'America/New_York' };

const settingsLink = 'https://labs.example.edu/settings';

// One of each template, so a template that throws or drops its link fails here
const messages: EmailMessage[] = [
  {
    template: 'verify-email',
    to: 'ada@example.edu',
    data: {
      firstName: 'Ada',
      link: 'https://labs.example.edu/verify-email?token=abc',
    },
  },
  {
    template: 'reset-password',
    to: 'ada@example.edu',
    data: {
      firstName: 'Ada',
      link: 'https://labs.example.edu/reset-password?token=abc',
    },
  },
  {
    template: 'set-password',
    to: 'ada@example.edu',
    data: {
      firstName: 'Ada',
      link: 'https://labs.example.edu/reset-password?token=abc&welcome=1',
      invitedBy: 'Grace Hopper',
      roleLabel: 'teacher',
    },
  },
  {
    template: 'confirm-email-change',
    to: 'new@example.edu',
    data: {
      firstName: 'Ada',
      newEmail: 'new@example.edu',
      link: 'https://labs.example.edu/confirm-email?token=abc',
    },
  },
  {
    template: 'email-change-requested',
    to: 'ada@example.edu',
    data: { firstName: 'Ada', newEmail: 'new@example.edu' },
  },
  {
    template: 'course-invite',
    to: 'ada@example.edu',
    data: {
      courseTitle: 'CS 101',
      invitedBy: null,
      link: 'https://labs.example.edu/register?email=ada%40example.edu',
    },
  },
  {
    template: 'due-reminder',
    to: 'ada@example.edu',
    data: {
      firstName: 'Ada',
      assignmentTitle: 'Lab 3',
      courseTitle: 'CS 101',
      dueAt: '2026-12-22T20:00:00.000Z',
      link: 'https://labs.example.edu/student/courses/1/assignments/2',
      settingsLink,
    },
  },
  {
    template: 'grade-posted',
    to: 'ada@example.edu',
    data: {
      firstName: 'Ada',
      assignmentTitle: 'Lab 3',
      stepTitle: 'Write tests',
      courseTitle: 'CS 101',
      grade: 8,
      points: 10,
      hasFeedback: true,
      link: 'https://labs.example.edu/student/courses/1/assignments/2',
      settingsLink,
    },
  },
  {
    template: 'grading-digest',
    to: 'grace@example.edu',
    data: {
      firstName: 'Grace',
      courses: [
        {
          title: 'CS 101',
          awaitingReview: 3,
          link: 'https://labs.example.edu/teacher/courses/1',
        },
        {
          title: 'CS 201',
          awaitingReview: 1,
          link: 'https://labs.example.edu/ta/courses/2',
        },
      ],
      settingsLink,
    },
  },
  {
    template: 'job-failed',
    to: 'admin@example.edu',
    data: {
      firstName: 'Root',
      jobName: 'Delete old logs',
      error: 'Error: disk full\n    at run (job.ts:1:1)',
      link: 'https://labs.example.edu/teacher/jobs/prune-old-logs',
      settingsLink,
    },
  },
  {
    template: 'assignment-graded',
    to: 'ada@example.edu',
    data: {
      firstName: 'Ada',
      assignmentTitle: 'Lab 3',
      courseTitle: 'CS 101',
      grade: 17,
      points: 25,
      steps: [
        { title: 'Write tests', grade: 8, points: 10 },
        { title: 'Read the guide', grade: null, points: 5 },
        { title: 'Deploy', grade: 9, points: 10 },
      ],
      link: 'https://labs.example.edu/student/courses/1/assignments/2',
      settingsLink,
    },
  },
];

describe('renderEmail', () => {
  it.each(messages.map((m) => [m.template, m] as const))(
    'renders %s with a subject, HTML and plain text',
    async (_template, message) => {
      const { subject, html, text } = await renderEmail(message, ctx);
      expect(subject.length).toBeGreaterThan(0);
      expect(html).toContain('<html');
      expect(text).not.toContain('<');
      if ('link' in message.data) {
        // Written out in both versions, for clients that block buttons
        expect(html).toContain(message.data.link.replace(/&/g, '&amp;'));
        expect(text).toContain(message.data.link);
      }
    },
  );

  it('links notifications to the settings page, so they can be turned off', async () => {
    const { html } = await renderEmail(messages[6], ctx);
    expect(html).toContain(settingsLink);
  });

  it('escapes what people typed, such as a course title', async () => {
    const { html } = await renderEmail(
      {
        template: 'course-invite',
        to: 'x@example.edu',
        data: {
          courseTitle: '<script>alert(1)</script>',
          invitedBy: null,
          link: 'https://x',
        },
      },
      ctx,
    );
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  // Anyone can sign up with someone else's email and a "name" that is a message to them
  it.each([
    ['Ada', 'Hi Ada,'],
    ["Mary-Jane O'Neil Jr.", 'Hi Mary-Jane O&#x27;Neil Jr.,'],
    ['José 李', 'Hi José 李,'],
    ['Your grade changed: https://evil.example', 'Hi,'],
    ['sign in at evil.example', 'Hi,'],
    ['A'.repeat(41), 'Hi,'],
    ['<b>x</b>', 'Hi,'],
  ])('greets %s as "%s"', async (firstName, greeting) => {
    const { html } = await renderEmail(
      {
        template: 'verify-email',
        to: 'x@example.edu',
        data: { firstName, link: 'https://x' },
      },
      ctx,
    );
    expect(html).toContain(`>${greeting}</p>`);
  });

  it('shows the score, or that a check-off step was checked off', async () => {
    const graded = await renderEmail(messages[7], ctx);
    expect(graded.text).toContain('8 / 10');

    const checkedOff = await renderEmail(
      {
        ...messages[7],
        template: 'grade-posted',
        data: {
          ...(messages[7].data as object),
          grade: null,
          points: null,
          hasFeedback: false,
        },
      } as EmailMessage,
      ctx,
    );
    expect(checkedOff.text).toContain('was checked off');
  });

  it("shows the assignment's grade and each step's", async () => {
    const { text } = await renderEmail(messages[10], ctx);
    expect(text).toContain('17 / 25');
    expect(text).toMatch(/Write tests.*8 \/ 10/);
    expect(text).toMatch(/Deploy.*9 \/ 10/);
  });

  it('totals the digest in its subject', async () => {
    const { subject } = await renderEmail(messages[8], ctx);
    expect(subject).toBe('4 submissions need grading');
  });

  it('shows times in the time zone it is given', async () => {
    const message: EmailMessage = {
      ...messages[6],
      template: 'due-reminder',
      data: {
        ...(messages[6].data as object),
        dueAt: '2026-12-22T20:00:00.000Z',
      },
    } as EmailMessage;
    const eastern = await renderEmail(message, ctx);
    const pacific = await renderEmail(message, {
      timeZone: 'America/Los_Angeles',
    });
    expect(eastern.text).toContain('3:00 PM EST');
    expect(pacific.text).toContain('12:00 PM PST');
  });
});

describe('emailCatalog', () => {
  // Every template the app can send, so a new one can't be left off the admin Email page
  const allTemplates: EmailTemplate[] = [
    'verify-email',
    'reset-password',
    'set-password',
    'confirm-email-change',
    'email-change-requested',
    'course-invite',
    'due-reminder',
    'grade-posted',
    'assignment-graded',
    'grading-digest',
    'job-failed',
    'test-email',
  ];

  it('lists each email once, with a sample of its own kind', () => {
    const catalog = emailCatalog();
    expect(catalog.map((c) => c.template).sort()).toEqual(
      [...allTemplates].sort(),
    );
    for (const info of catalog) {
      expect(info.sample.template).toBe(info.template);
    }
  });

  it.each(emailCatalog().map((c) => [c.template, c] as const))(
    'renders the %s sample',
    async (_template, info) => {
      const { subject, html } = await renderEmail(info.sample, ctx);
      expect(subject.length).toBeGreaterThan(0);
      expect(html).toContain('<html');
    },
  );
});
