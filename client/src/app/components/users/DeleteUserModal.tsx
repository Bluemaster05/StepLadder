"use client";

import { useEffect, useState } from "react";
import modalStyles from "@/app/components/assignment/ConfirmDeleteStepModal.module.css";
import runStyles from "@/app/components/grading-runs/grading-runs.module.css";
import styles from "./users.module.css";

export interface DeleteUserModalProps {
  name: string;
  email: string;
  deleting: boolean;
  /** Why the last attempt failed */
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

/** Deleting an account asks for its email, typed out, before the button works. */
export function DeleteUserModal({
  name,
  email,
  deleting,
  error,
  onConfirm,
  onClose,
}: DeleteUserModalProps) {
  const [typedEmail, setTypedEmail] = useState("");
  const matches = typedEmail.trim().toLowerCase() === email.toLowerCase();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !deleting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deleting, onClose]);

  return (
    <div
      className={modalStyles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-user-title"
    >
      <form
        className={modalStyles.modalContainer}
        onSubmit={(e) => {
          e.preventDefault();
          if (matches && !deleting) onConfirm();
        }}
      >
        <div className={modalStyles.modalHeader}>
          <div className={modalStyles.modalHeaderTitleGroup}>
            <div className={modalStyles.dangerIconBadge} aria-hidden="true">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                <line x1="10" y1="11" x2="10" y2="17" />
                <line x1="14" y1="11" x2="14" y2="17" />
              </svg>
            </div>
            <h2 id="delete-user-title" className={modalStyles.modalTitle}>
              Delete user
            </h2>
          </div>
          <button
            type="button"
            className={modalStyles.modalCloseButton}
            onClick={onClose}
            aria-label="Close dialog"
            disabled={deleting}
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

        <div className={modalStyles.modalBody}>
          {error && (
            <div className={modalStyles.modalErrorAlert} role="alert">
              {error}
            </div>
          )}
          <p className={modalStyles.modalText}>
            This permanently deletes <span className={modalStyles.stepTitleHighlight}>{name}</span>
            &apos;s account. It cannot be undone.
          </p>
          <label className={`${runStyles.field} ${styles.deleteConfirmField}`}>
            <span>
              Type <strong>{email}</strong> to confirm
            </span>
            <input
              type="text"
              className={runStyles.input}
              value={typedEmail}
              onChange={(e) => setTypedEmail(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              autoFocus
            />
          </label>
        </div>

        <div className={modalStyles.modalActions}>
          <button
            type="button"
            className={modalStyles.cancelButton}
            onClick={onClose}
            disabled={deleting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={modalStyles.deleteButton}
            disabled={deleting || !matches}
          >
            <span>{deleting ? "Deleting..." : "Delete user"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
