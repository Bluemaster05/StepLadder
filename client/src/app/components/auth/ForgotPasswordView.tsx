"use client";

import Link from "next/link";
import { AuthFrame, AuthSubmitButton } from "./AuthFrame";
import type { ForgotPasswordFormState } from "./types";
import styles from "./auth.module.css";

export interface ForgotPasswordViewProps {
  form: ForgotPasswordFormState;
}

/** Asks for an email to send a password reset link to. */
export function ForgotPasswordView({ form }: ForgotPasswordViewProps) {
  const { email, setEmail, error, sentMessage, loading, handleSubmit } = form;

  return (
    <AuthFrame title="Forgot password">
      <form onSubmit={handleSubmit} className={styles.card}>
        {sentMessage ? (
          <div className={styles.successBox} role="status">
            {sentMessage} The link works for 1 hour. Check your spam folder if it doesn&apos;t
            arrive in a few minutes.
          </div>
        ) : (
          <>
            <p className={styles.intro}>
              Enter the email you sign in with, and we&apos;ll send you a link to choose a new
              password.
            </p>
            {error && <div className={styles.errorBox}>{error}</div>}
            <div className={styles.field}>
              <label htmlFor="email" className={styles.label}>
                Email:
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                disabled={loading}
                className={styles.input}
              />
            </div>
          </>
        )}

        <div className={styles.actions}>
          {!sentMessage && (
            <AuthSubmitButton disabled={loading}>
              {loading ? "Sending..." : "Send reset link"}
            </AuthSubmitButton>
          )}
          <Link href="/login" className={styles.switchLink}>
            Back to log in
          </Link>
        </div>
      </form>
    </AuthFrame>
  );
}
