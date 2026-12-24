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
        preview="Confirm your email address"
        heading="Verify your email"
      >
        <Text style={textStyle}>Hi {firstName},</Text>
        <Text style={textStyle}>
          Confirm your email address to finish setting up your StepLadder
          account and access any pending course invites.
        </Text>
        <ActionButton href={link}>Verify email</ActionButton>
        <Text style={mutedTextStyle}>This link expires in 48 hours.</Text>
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
        preview="Reset your StepLadder password"
        heading="Reset your password"
      >
        <Text style={textStyle}>Hi {firstName},</Text>
        <Text style={textStyle}>
          We received a request to reset your StepLadder password. Use the
          button below to set a new one:
        </Text>
        <ActionButton href={link}>Choose a new password</ActionButton>
        <Text style={mutedTextStyle}>
          This link expires in 1 hour and can only be used once. If you
          didn&apos;t request this, ignore this email — your password won&apos;t
          change.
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
          {invitedBy ? `${invitedBy} created` : 'An administrator created'} a{' '}
          {roleLabel} account for you on StepLadder. Choose a password to sign
          in:
        </Text>
        <ActionButton href={link}>Choose a password</ActionButton>
        <Text style={mutedTextStyle}>
          This link expires in 7 days. If it expires, use &quot;Forgot
          password&quot; on the sign-in page to request a new one.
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
          Confirm that you want to change your StepLadder email address to{' '}
          <strong>{newEmail}</strong>:
        </Text>
        <ActionButton href={link}>Confirm new email</ActionButton>
        <Text style={mutedTextStyle}>
          This link expires in 24 hours. Your current email remains active until
          confirmed.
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
        preview={`Email change requested to ${newEmail}`}
        heading="Email change requested"
      >
        <Text style={textStyle}>Hi {firstName},</Text>
        <Text style={textStyle}>
          A request was made to change your StepLadder account email to{' '}
          <strong>{newEmail}</strong>. No change will take effect until the new
          address is confirmed.
        </Text>
        <Text style={textStyle}>
          If this wasn&apos;t you, change your password immediately and contact
          your instructor or administrator.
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
        preview={`Create an account to join ${courseTitle}`}
        heading={`Join ${courseTitle}`}
      >
        <Text style={textStyle}>
          {invitedBy ?? 'Your instructor'} invited you to{' '}
          <strong>{courseTitle}</strong> on StepLadder. Create an account with
          this email address and verify it to access the course.
        </Text>
        <ActionButton href={link}>Create account</ActionButton>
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
        preview="Your mail server settings are working"
        heading="Email is working"
      >
        <Text style={textStyle}>
          This is a test email{sentBy ? ` sent by ${sentBy}` : ''} from
          StepLadder confirming your mail server settings are working.
        </Text>
      </EmailLayout>
    ),
  };
}
