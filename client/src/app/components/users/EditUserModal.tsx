"use client";

import { useEffect, useState } from "react";
import modalStyles from "@/app/components/assignment/ConfirmPublishModal.module.css";
import runStyles from "@/app/components/grading-runs/grading-runs.module.css";
import type { EditUserFormState } from "./types";
import styles from "./users.module.css";

export interface EditUserModalProps {
  onClose: () => void;
  form: EditUserFormState;
}

/** Change an account's name or email, or set a new password, in the Create user dialog's style. */
export function EditUserModal({ onClose, form }: EditUserModalProps) {
  const { submitting, mode } = form;
  const [showPassword, setShowPassword] = useState(false);
  const title =
    mode === "name" ? "Change name" : mode === "email" ? "Change email" : "Change password";

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [submitting, onClose]);

  return (
    <div
      className={modalStyles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-user-title"
    >
      <form
        className={modalStyles.modalContainer}
        onSubmit={(e) => {
          e.preventDefault();
          form.onSubmit();
        }}
      >
        <div className={modalStyles.modalHeader}>
          <h2 id="edit-user-title" className={modalStyles.modalTitle}>
            {title}
          </h2>
          <button
            type="button"
            className={modalStyles.modalCloseButton}
            onClick={onClose}
            aria-label="Close dialog"
            disabled={submitting}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className={`${modalStyles.modalBody} ${styles.createFields}`}>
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
          <p className={modalStyles.modalSubtext}>
            {mode === "name"
              ? `The name shown for ${form.currentEmail} across the app.`
              : mode === "email"
              ? `They will sign in with the new email instead of ${form.currentEmail}.`
              : form.isCurrentUser
                ? "Your other devices will be signed out within 30 minutes. You stay signed in here."
                : "Share the new password with them. They will be signed out everywhere within 30 minutes."}
          </p>
          {form.errorMessage && (
            <p className={`${modalStyles.modalSubtext} ${runStyles.errorText}`} role="alert">
              {form.errorMessage}
            </p>
          )}
        </div>

        <div className={modalStyles.modalActions}>
          <button
            type="button"
            className={modalStyles.cancelButton}
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={modalStyles.publishButton}
            disabled={submitting || !form.canSubmit}
          >
            {submitting ? "Saving..." : title}
          </button>
        </div>
      </form>
    </div>
  );
}
