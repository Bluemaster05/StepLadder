"use client";

import { useState } from "react";
import runStyles from "@/app/components/grading-runs/grading-runs.module.css";
import type { EditUserFormState } from "./types";
import styles from "./users.module.css";

export interface EditUserFieldsProps {
  form: EditUserFormState;
  /** Class for the hint and error lines under the inputs */
  subtextClassName: string;
}

/** The inputs for changing a name, email or password: in the edit dialog, or inline on a user's page. */
export function EditUserFields({ form, subtextClassName }: EditUserFieldsProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <>
      {form.mode === "name" ? (
        <>
          <label className={runStyles.field}>
            First name
            <input
              type="text"
              className={runStyles.input}
              value={form.firstName}
              onChange={(e) => form.setFirstName(e.target.value)}
              maxLength={100}
              required
              autoFocus
            />
          </label>
          <label className={runStyles.field}>
            Last name
            <input
              type="text"
              className={runStyles.input}
              value={form.lastName}
              onChange={(e) => form.setLastName(e.target.value)}
              maxLength={100}
              required
            />
          </label>
        </>
      ) : form.mode === "email" ? (
        <label className={runStyles.field}>
          New email
          <input
            type="email"
            className={runStyles.input}
            value={form.value}
            onChange={(e) => form.setValue(e.target.value)}
            required
            autoFocus
          />
        </label>
      ) : (
        <>
          <label className={runStyles.field}>
            New password for {form.currentEmail} (at least 6 characters)
            <input
              type={showPassword ? "text" : "password"}
              className={runStyles.input}
              value={form.value}
              onChange={(e) => form.setValue(e.target.value)}
              minLength={6}
              required
              autoFocus
              autoComplete="new-password"
            />
          </label>
          <label className={styles.showPassword}>
            <input
              type="checkbox"
              checked={showPassword}
              onChange={(e) => setShowPassword(e.target.checked)}
            />
            Show password
          </label>
        </>
      )}
      <p className={subtextClassName}>
        {form.mode === "name"
          ? `The name shown for ${form.currentEmail} across the app.`
          : form.mode === "email"
          ? `They will sign in with the new email instead of ${form.currentEmail}.`
          : form.isCurrentUser
            ? "Your other devices will be signed out within 30 minutes. You stay signed in here."
            : "Share the new password with them. They will be signed out everywhere within 30 minutes."}
      </p>
      {form.errorMessage && (
        <p className={`${subtextClassName} ${runStyles.errorText}`} role="alert">
          {form.errorMessage}
        </p>
      )}
    </>
  );
}
