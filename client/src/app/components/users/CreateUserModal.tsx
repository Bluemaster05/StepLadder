"use client";

import { useEffect } from "react";
import modalStyles from "@/app/components/assignment/ConfirmPublishModal.module.css";
import runStyles from "@/app/components/grading-runs/grading-runs.module.css";
import { ACCOUNT_TYPES, type CreateUserFormState } from "./types";
import styles from "./users.module.css";

export interface CreateUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  form: CreateUserFormState;
}

/** Create any kind of account, in the same dialog style as the rest of the app. */
export function CreateUserModal({ isOpen, onClose, form }: CreateUserModalProps) {
  const { submitting } = form;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={modalStyles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-user-title"
    >
      <form
        className={modalStyles.modalContainer}
        onSubmit={(e) => {
          e.preventDefault();
          form.onSubmit();
        }}
      >
        <div className={modalStyles.modalHeader}>
          <h2 id="create-user-title" className={modalStyles.modalTitle}>
            Create user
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
          <label className={runStyles.field}>
            Email
            <input
              type="email"
              className={runStyles.input}
              value={form.email}
              onChange={(e) => form.setEmail(e.target.value)}
              required
            />
          </label>
          <label className={styles.showPassword}>
            <input
              type="checkbox"
              checked={form.sendSetupLink}
              onChange={(e) => form.setSendSetupLink(e.target.checked)}
            />
            Email them a link to choose their own password
          </label>
          {!form.sendSetupLink && (
            <label className={runStyles.field}>
              Password (at least 6 characters)
              <input
                type="password"
                className={runStyles.input}
                value={form.password}
                onChange={(e) => form.setPassword(e.target.value)}
                minLength={6}
                required
                autoComplete="new-password"
              />
            </label>
          )}
          <label className={runStyles.field}>
            Account type
            <select
              className={runStyles.select}
              value={form.accountType}
              onChange={(e) =>
                form.setAccountType(
                  ACCOUNT_TYPES.find((t) => t.type === e.target.value)?.type ?? form.accountType
                )
              }
            >
              {ACCOUNT_TYPES.map(({ type, label }) => (
                <option key={type} value={type}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <p className={modalStyles.modalSubtext}>
            {form.sendSetupLink
              ? "They get an email with a link to choose a password. The link works for 7 days."
              : "Share the password with the new user. They also get an email to verify their address."}{" "}
            Teachers can then make courses; platform admins manage users, logs and platform settings.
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
          <button type="submit" className={modalStyles.publishButton} disabled={submitting}>
            {submitting ? "Creating..." : "Create user"}
          </button>
        </div>
      </form>
    </div>
  );
}
