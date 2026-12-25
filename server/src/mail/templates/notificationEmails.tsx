import { Link, Section, Text } from '@react-email/components';
import type { EmailTemplateData } from '../emailMessage';
import {
  ActionButton,
  EmailLayout,
  insetStyle,
  linkStyle,
  mutedTextStyle,
  textStyle,
} from './EmailLayout';
import {
  formatEmailDate,
  type EmailContent,
  type RenderContext,
} from './types';

export function dueReminder(
  {
    firstName,
    assignmentTitle,
    courseTitle,
    dueAt,
    link,
    settingsLink,
  }: EmailTemplateData['due-reminder'],
  { timeZone }: RenderContext,
): EmailContent {
  const due = formatEmailDate(dueAt, timeZone);
  return {
    subject: `Reminder: ${assignmentTitle} is due soon`,
    element: (
      <EmailLayout
        preview={`${assignmentTitle} is due ${due}`}
        heading={`${assignmentTitle} is due soon`}
        settingsLink={settingsLink}
      >
        <Text style={textStyle}>Hi {firstName},</Text>
        <Text style={textStyle}>
          <strong>{assignmentTitle}</strong> in {courseTitle} is due{' '}
          <strong>{due}</strong> and has incomplete steps.
        </Text>
        <ActionButton href={link}>Open assignment</ActionButton>
      </EmailLayout>
    ),
  };
}

export function gradePosted({
  firstName,
  assignmentTitle,
  stepTitle,
  courseTitle,
  grade,
  points,
  hasFeedback,
  link,
  settingsLink,
}: EmailTemplateData['grade-posted']): EmailContent {
  const score =
    grade === null ? null : points ? `${grade} / ${points}` : `${grade}`;
  return {
    subject: `Graded: ${stepTitle} in ${assignmentTitle}`,
    element: (
      <EmailLayout
        preview={score ? `${stepTitle}: ${score}` : `${stepTitle} checked off`}
        heading="Your work was graded"
        settingsLink={settingsLink}
      >
        <Text style={textStyle}>Hi {firstName},</Text>
        <Text style={textStyle}>
          Your submission for <strong>{stepTitle}</strong> in {assignmentTitle}{' '}
          ({courseTitle}){' '}
          {score ? (
            <>
              received <strong>{score}</strong>
            </>
          ) : (
            'was checked off'
          )}
          .{hasFeedback ? ' New feedback was added.' : ''}
        </Text>
        <ActionButton href={link}>
          {hasFeedback ? 'View feedback' : 'Open assignment'}
        </ActionButton>
      </EmailLayout>
    ),
  };
}

export function assignmentGraded({
  firstName,
  assignmentTitle,
  courseTitle,
  grade,
  points,
  steps,
  link,
  settingsLink,
}: EmailTemplateData['assignment-graded']): EmailContent {
  const total = `${grade} / ${points}`;
  return {
    subject: `Graded: ${assignmentTitle}`,
    element: (
      <EmailLayout
        preview={`All steps graded: ${total}`}
        heading={`${assignmentTitle} is fully graded`}
        settingsLink={settingsLink}
      >
        <Text style={textStyle}>Hi {firstName},</Text>
        <Text style={textStyle}>
          Every step of <strong>{assignmentTitle}</strong> in {courseTitle} has
          been graded. Your total grade is <strong>{total}</strong>.
        </Text>
        <Section style={{ margin: '0 0 16px' }}>
          {steps.map((step, i) => (
            <Text key={i} style={{ ...textStyle, margin: '0 0 8px' }}>
              {step.title}: {step.grade ?? '-'} / {step.points}
            </Text>
          ))}
        </Section>
        <ActionButton href={link}>View grades and feedback</ActionButton>
      </EmailLayout>
    ),
  };
}

export function gradingDigest({
  firstName,
  courses,
  settingsLink,
}: EmailTemplateData['grading-digest']): EmailContent {
  const total = courses.reduce((sum, c) => sum + c.awaitingReview, 0);
  const plural = total === 1 ? 'submission needs' : 'submissions need';
  return {
    subject: `${total} ${plural} grading`,
    element: (
      <EmailLayout
        preview={`${total} ${plural} grading across ${courses.length} course${courses.length === 1 ? '' : 's'}`}
        heading={`${total} ${plural} grading`}
        settingsLink={settingsLink}
      >
        <Text style={textStyle}>Hi {firstName},</Text>
        <Text style={textStyle}>Submissions awaiting review:</Text>
        <Section style={{ margin: '0 0 16px' }}>
          {courses.map((course) => (
            <Text key={course.link} style={{ ...textStyle, margin: '0 0 8px' }}>
              <Link href={course.link} style={linkStyle}>
                {course.title}
              </Link>
              : {course.awaitingReview} waiting
            </Text>
          ))}
        </Section>
        <Text style={mutedTextStyle}>
          Sent at most once daily when submissions are awaiting review.
        </Text>
      </EmailLayout>
    ),
  };
}

export function jobFailed({
  firstName,
  jobName,
  error,
  link,
  settingsLink,
}: EmailTemplateData['job-failed']): EmailContent {
  // The first lines say what went wrong; the full stack is on the job's page
  const summary = error.split('\n').slice(0, 4).join('\n');
  return {
    subject: `Platform job failed: ${jobName}`,
    element: (
      <EmailLayout
        preview={summary.split('\n')[0] ?? 'A platform job failed'}
        heading={`${jobName} failed`}
        settingsLink={settingsLink}
      >
        <Text style={textStyle}>Hi {firstName},</Text>
        <Text style={textStyle}>
          The platform job <strong>{jobName}</strong> failed:
        </Text>
        <Text
          style={{
            ...textStyle,
            ...insetStyle,
            fontFamily: 'Menlo, Consolas, monospace',
            fontSize: '13px',
            padding: '12px',
            whiteSpace: 'pre-wrap',
          }}
        >
          {summary}
        </Text>
        <ActionButton href={link}>View job runs</ActionButton>
      </EmailLayout>
    ),
  };
}
