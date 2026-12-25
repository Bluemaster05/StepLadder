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
            {sentMessage} The link expires in 1 hour. Check your spam folder if you don&apos;t see
            it.
          </div>
        ) : (
          <>
            <p className={styles.intro}>
              Enter your account email to receive a password reset link.
            </p>
            {error && (
              <div className={styles.errorBox} role="alert">
                {error}
              </div>
            )}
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
                maxLength={255}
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
