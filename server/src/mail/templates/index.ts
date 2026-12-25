import { render } from '@react-email/components';
import type {
  EmailMessage,
  EmailTemplate,
  EmailTemplateData,
  RenderedEmail,
} from '../emailMessage';
import type { EmailContent, RenderContext } from './types';
import {
  confirmEmailChange,
  courseInvite,
  emailChangeRequested,
  resetPassword,
  setPassword,
  testEmail,
  verifyEmail,
} from './accountEmails';
import {
  assignmentGraded,
  dueReminder,
  gradePosted,
  gradingDigest,
  jobFailed,
} from './notificationEmails';

export type { RenderContext } from './types';

const templates: {
  [T in EmailTemplate]: (
    data: EmailTemplateData[T],
    context: RenderContext,
  ) => EmailContent;
} = {
  'verify-email': verifyEmail,
  'reset-password': resetPassword,
  'set-password': setPassword,
  'confirm-email-change': confirmEmailChange,
  'email-change-requested': emailChangeRequested,
  'course-invite': courseInvite,
  'due-reminder': dueReminder,
  'grade-posted': gradePosted,
  'assignment-graded': assignmentGraded,
  'grading-digest': gradingDigest,
  'test-email': testEmail,
  'job-failed': jobFailed,
};

function contentOf<T extends EmailTemplate>(
  template: T,
  data: EmailTemplateData[T],
  context: RenderContext,
): EmailContent {
  return templates[template](data, context);
}

/** The subject, HTML and plain-text version of a message, ready to send. */
export async function renderEmail(
  message: EmailMessage,
  context: RenderContext,
): Promise<RenderedEmail> {
  const { subject, element } = contentOf(
    message.template,
    message.data,
    context,
  );
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ]);
  return { subject, html, text };
}
