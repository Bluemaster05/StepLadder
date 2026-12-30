"use client";

import Link from "next/link";
import { AuthFrame, AuthSubmitButton } from "./AuthFrame";
import type { ResetPasswordFormState } from "./types";
import styles from "./auth.module.css";
import { MIN_PASSWORD_LENGTH } from "@/lib/passwordRules";

export interface ResetPasswordViewProps {
  form: ResetPasswordFormState;
}

/** Choose a password from an emailed link: a reset, or a new account's first password. */
export function ResetPasswordView({ form }: ResetPasswordViewProps) {
  const {
    welcome,
    missingToken,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    error,
    doneMessage,
    loading,
    handleSubmit,
  } = form;

  if (missingToken) {
    return (
      <AuthFrame title="Choose a password">
        <div className={styles.card}>
          <div className={styles.errorBox}>
            This reset link is missing or incomplete. Reopen the link from your email or request a
            new one.
          </div>
          <div className={styles.actions}>
            <Link href="/forgot-password" className={styles.switchLink}>
              Request a new link
            </Link>
          </div>
        </div>
      </AuthFrame>
    );
  }

  if (doneMessage) {
    return (
      <AuthFrame title={welcome ? "You're all set" : "Password changed"}>
        <div className={styles.card}>
          <div className={styles.successBox} role="status">
            {doneMessage}
          </div>
          <div className={styles.actions}>
            <Link href="/login" className={styles.submitButton}>
              Log in
            </Link>
          </div>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={welcome ? "Choose a password" : "Reset password"}>
      <form onSubmit={handleSubmit} className={styles.card}>
        {welcome && (
          <p className={styles.intro}>
            Welcome to StepLadder. Set a password to finish activating your account.
          </p>
        )}
        {error && (
          <div className={styles.errorBox} role="alert">
            {/* The link below says where to get a new one */}
            {error.replace(" Ask for a new one.", "")}
            {error.includes("expired") && (
              <>
                {" "}
                <Link href="/forgot-password">Request a new link</Link>.
              </>
            )}
          </div>
        )}

        <div className={styles.field}>
          <label htmlFor="password" className={styles.label}>
            New password:
          </label>
          <input
            id="password"
            type="password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            disabled={loading}
            className={styles.input}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="confirmPassword" className={styles.label}>
            Confirm password:
          </label>
          <input
            id="confirmPassword"
            type="password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            disabled={loading}
            className={styles.input}
          />
        </div>

        <div className={styles.actions}>
          <AuthSubmitButton disabled={loading}>
            {loading ? "Saving..." : "Save password"}
          </AuthSubmitButton>
        </div>
      </form>
    </AuthFrame>
  );
}
