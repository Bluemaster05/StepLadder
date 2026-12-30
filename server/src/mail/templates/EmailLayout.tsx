import type { ReactNode } from 'react';
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from '@react-email/components';

// Inline styles only: most email clients ignore <style> blocks and external CSS. The
// site's light palette (client/src/app/globals.css); emails have no dark mode of their own
const colors = {
  page: '#FAF7F2',
  card: '#FFFCF8',
  text: '#14191E',
  muted: '#625F5C',
  // Lavender is too faint for text on light backgrounds, so links use deep purple
  accent: '#7351A8',
  primary: '#AB89F1',
  onPrimary: '#14191E',
  border: '#D7D0C8',
  inset: '#F0EBE4',
};

/** A recessed block, e.g. for an error message */
export const insetStyle = {
  backgroundColor: colors.inset,
  borderRadius: '6px',
};

const styles = {
  body: {
    backgroundColor: colors.page,
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    margin: 0,
    padding: '24px 0',
  },
  container: {
    backgroundColor: colors.card,
    border: `1px solid ${colors.border}`,
    borderRadius: '8px',
    margin: '0 auto',
    maxWidth: '560px',
    padding: '32px',
  },
  brand: {
    color: colors.accent,
    fontSize: '14px',
    fontWeight: 700,
    letterSpacing: '0.04em',
    margin: '0 0 16px',
    textTransform: 'uppercase' as const,
  },
  heading: {
    color: colors.text,
    fontSize: '22px',
    fontWeight: 600,
    lineHeight: '1.3',
    margin: '0 0 16px',
  },
  footer: {
    color: colors.muted,
    fontSize: '12px',
    lineHeight: '1.5',
    margin: '0',
  },
};

/** A link inside the text, in the brand's link color */
export const linkStyle = { color: colors.accent };

export const textStyle = {
  color: colors.text,
  fontSize: '15px',
  lineHeight: '1.6',
  margin: '0 0 16px',
};

export const mutedTextStyle = {
  ...textStyle,
  color: colors.muted,
  fontSize: '13px',
};

interface EmailLayoutProps {
  /** The line inbox lists show after the subject */
  preview: string;
  heading: string;
  children: ReactNode;
  /** Shown in the footer on notifications, so people can turn them off */
  settingsLink?: string;
}

/** The frame every email shares: brand, heading, content and footer. */
export function EmailLayout({
  preview,
  heading,
  children,
  settingsLink,
}: EmailLayoutProps) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Text style={styles.brand}>StepLadder</Text>
          <Heading as="h1" style={styles.heading}>
            {heading}
          </Heading>
          {children}
          <Hr style={{ borderColor: colors.border, margin: '24px 0 16px' }} />
          {settingsLink ? (
            <Text style={styles.footer}>
              You&apos;re receiving this email based on your notification
              preferences.{' '}
              <Link href={settingsLink} style={{ color: colors.accent }}>
                Manage notification settings
              </Link>
              .
            </Text>
          ) : (
            <Text style={styles.footer}>
              This is an automated account email from StepLadder. If you
              weren&apos;t expecting it, you can ignore it.
            </Text>
          )}
        </Container>
      </Body>
    </Html>
  );
}

/** The main call to action, with the link written out below it for clients that block buttons. */
/**
 * What a person can call themselves in an email. Anyone can sign up with someone else's
 * address, and the "name" would then be a message from us to them, link and all.
 */
const PLAIN_NAME = /^(?!.*\S\.\p{L}{2})[\p{L}\p{M}\p{N}'’. -]{1,40}$/u;

export function Greeting({ name }: { name: string }) {
  return (
    <Text style={textStyle}>
      {PLAIN_NAME.test(name) ? `Hi ${name},` : 'Hi,'}
    </Text>
  );
}

export function ActionButton({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Section style={{ margin: '8px 0 24px' }}>
      <Button
        href={href}
        style={{
          backgroundColor: colors.primary,
          borderRadius: '6px',
          color: colors.onPrimary,
          display: 'inline-block',
          fontSize: '15px',
          fontWeight: 600,
          padding: '12px 20px',
          textDecoration: 'none',
        }}
      >
        {children}
      </Button>
      <Text style={{ ...mutedTextStyle, margin: '16px 0 0' }}>
        Or paste this link into your browser:
        <br />
        <Link
          href={href}
          style={{ color: colors.accent, wordBreak: 'break-all' }}
        >
          {href}
        </Link>
      </Text>
    </Section>
  );
}
