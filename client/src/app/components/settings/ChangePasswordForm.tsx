"use client";

import configStyles from "@/app/components/grader-configs/grader-configs.module.css";
import type { ChangePasswordFormState } from "./types";
import styles from "./settings.module.css";
import { MIN_PASSWORD_LENGTH } from "@/lib/passwordRules";

export interface ChangePasswordFormProps {
  form: ChangePasswordFormState;
}

/** Changes the signed-in user's password; replaced by a notice once it is changed. */
export function ChangePasswordForm({ form }: ChangePasswordFormProps) {
  return (
    <>
      <h3 id="change-password-title" className={styles.subheading}>
        Change password
      </h3>
      {form.doneMessage ? (
        <p className={configStyles.notice} role="status">
          {form.doneMessage}
        </p>
      ) : (
        <form
          className={styles.accountForm}
          aria-labelledby="change-password-title"
          onSubmit={(e) => {
            e.preventDefault();
            form.onSubmit();
          }}
        >
          <label className={configStyles.field}>
            <span className={configStyles.label}>Current password</span>
            <input
              type="password"
              className={configStyles.input}
              value={form.currentPassword}
              onChange={(e) => form.setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              maxLength={128}
              required
            />
          </label>
          <label className={configStyles.field}>
            <span className={configStyles.label}>New password</span>
            <input
              type="password"
              className={configStyles.input}
              value={form.newPassword}
              onChange={(e) => form.setNewPassword(e.target.value)}
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={128}
              required
            />
          </label>
          <label className={configStyles.field}>
            <span className={configStyles.label}>Confirm new password</span>
            <input
              type="password"
              className={configStyles.input}
              value={form.confirmPassword}
              onChange={(e) => form.setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              maxLength={128}
              required
            />
          </label>
          <button
            type="submit"
            className={`${configStyles.button} ${configStyles.buttonPrimary}`}
            disabled={form.submitting}
          >
            {form.submitting ? "Saving..." : "Change password"}
          </button>
        </form>
      )}
      {form.error && (
        <p className={styles.error} role="alert">
          {form.error}
        </p>
      )}
    </>
  );
}
