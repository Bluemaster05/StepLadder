import { Text } from '@react-email/components';
import type { EmailTemplateData } from '../emailMessage';
import {
  ActionButton,
  EmailLayout,
  mutedTextStyle,
  textStyle,
} from './EmailLayout';
import type { EmailContent } from './types';

export function verifyEmail({
  firstName,
  link,
}: EmailTemplateData['verify-email']): EmailContent {
  return {
    subject: 'Verify your email for StepLadder',
    element: (
      <EmailLayout
        preview="Confirm this is your email address"
        heading="Verify your email"
      >
        <Text style={textStyle}>Hi {firstName},</Text>
        <Text style={textStyle}>
          Confirm that this is your email address to finish setting up your
          StepLadder account. Courses you were invited to will show up once
          it&apos;s verified.
        </Text>
        <ActionButton href={link}>Verify email</ActionButton>
        <Text style={mutedTextStyle}>This link works for 48 hours.</Text>
      </EmailLayout>
    ),
  };
}

export function resetPassword({
  firstName,
  link,
}: EmailTemplateData['reset-password']): EmailContent {
  return {
    subject: 'Reset your StepLadder password',
    element: (
      <EmailLayout
        preview="Someone asked to reset your password"
        heading="Reset your password"
      >
        <Text style={textStyle}>Hi {firstName},</Text>
        <Text style={textStyle}>
          Someone asked to reset the password for your StepLadder account. If it
          was you, choose a new password:
        </Text>
        <ActionButton href={link}>Choose a new password</ActionButton>
        <Text style={mutedTextStyle}>
          This link works for 1 hour and only once. If you didn&apos;t ask for
          this, ignore this email and your password stays the same.
        </Text>
      </EmailLayout>
    ),
  };
}

export function setPassword({
  firstName,
  link,
  invitedBy,
  roleLabel,
}: EmailTemplateData['set-password']): EmailContent {
  return {
    subject: 'Your StepLadder account is ready',
    element: (
      <EmailLayout
        preview="Choose a password to start using StepLadder"
        heading="Welcome to StepLadder"
      >
        <Text style={textStyle}>Hi {firstName},</Text>
        <Text style={textStyle}>
          {invitedBy ? `${invitedBy} made` : 'An administrator made'} a{' '}
          {roleLabel} account for you on StepLadder. Choose a password to sign
          in:
        </Text>
        <ActionButton href={link}>Choose a password</ActionButton>
        <Text style={mutedTextStyle}>
          This link works for 7 days. If it expires, use &quot;Forgot
          password&quot; on the sign-in page to get a new one.
        </Text>
      </EmailLayout>
    ),
  };
}

export function confirmEmailChange({
  firstName,
  link,
  newEmail,
}: EmailTemplateData['confirm-email-change']): EmailContent {
  return {
    subject: 'Confirm your new email for StepLadder',
    element: (
      <EmailLayout
        preview="Confirm your new email address"
        heading="Confirm your new email"
      >
        <Text style={textStyle}>Hi {firstName},</Text>
        <Text style={textStyle}>
          You asked to change the email on your StepLadder account to{' '}
          <strong>{newEmail}</strong>. Confirm to make the change:
        </Text>
        <ActionButton href={link}>Confirm new email</ActionButton>
        <Text style={mutedTextStyle}>
          This link works for 24 hours. Until you confirm, your account keeps
          its current email.
        </Text>
      </EmailLayout>
    ),
  };
}

export function emailChangeRequested({
  firstName,
  newEmail,
}: EmailTemplateData['email-change-requested']): EmailContent {
  return {
    subject: 'Your StepLadder email is being changed',
    element: (
      <EmailLayout
        preview={`Someone asked to change your email to ${newEmail}`}
        heading="Email change requested"
      >
        <Text style={textStyle}>Hi {firstName},</Text>
        <Text style={textStyle}>
          Someone signed in to your StepLadder account asked to change its email
          to <strong>{newEmail}</strong>. The change only happens once that
          address confirms it.
        </Text>
        <Text style={textStyle}>
          If this wasn&apos;t you, change your password now and tell your
          teacher or administrator.
        </Text>
      </EmailLayout>
    ),
  };
}

export function courseInvite({
  courseTitle,
  invitedBy,
  link,
}: EmailTemplateData['course-invite']): EmailContent {
  return {
    subject: `You're invited to ${courseTitle} on StepLadder`,
    element: (
      <EmailLayout
        preview={`Make an account to join ${courseTitle}`}
        heading={`Join ${courseTitle}`}
      >
        <Text style={textStyle}>
          {invitedBy ?? 'Your teacher'} added you to{' '}
          <strong>{courseTitle}</strong> on StepLadder, where you&apos;ll find
          and turn in its assignments.
        </Text>
        <Text style={textStyle}>
          Make an account with this email address. Once you verify it, the
          course shows up on your dashboard.
        </Text>
        <ActionButton href={link}>Make an account</ActionButton>
      </EmailLayout>
    ),
  };
}

export function testEmail({
  sentBy,
}: EmailTemplateData['test-email']): EmailContent {
  return {
    subject: 'StepLadder test email',
    element: (
      <EmailLayout
        preview="Your mail server settings work"
        heading="Email is working"
      >
        <Text style={textStyle}>
          This is a test email{sentBy ? ` sent by ${sentBy}` : ''} from the
          StepLadder Email page. If you can read it, StepLadder can send email
          with the settings you saved.
        </Text>
      </EmailLayout>
    ),
  };
}
