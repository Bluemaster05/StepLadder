"use client";

import styles from "./verify-email-banner.module.css";

export interface VerifyEmailBannerState {
  email: string;
  sending: boolean;
  /** What happened after "Resend": sent, or why it wasn't */
  message: string | null;
  onResend: () => void;
}

/** Asks a user who hasn't verified their email to use the link we sent. */
export function VerifyEmailBanner({ email, sending, message, onResend }: VerifyEmailBannerState) {
  return (
    <div className={styles.banner} role="status">
      <p className={styles.text}>
        Check <strong>{email}</strong> for a verification link to enable notifications and pending
        course invites.
      </p>
      <div className={styles.actions}>
        {message && <span className={styles.message}>{message}</span>}
        <button type="button" className={styles.button} onClick={onResend} disabled={sending}>
          {sending ? "Sending..." : "Resend email"}
        </button>
      </div>
    </div>
  );
}
