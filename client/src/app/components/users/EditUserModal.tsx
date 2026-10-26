"use client";

import { useEffect } from "react";
import modalStyles from "@/app/components/assignment/ConfirmPublishModal.module.css";
import { EditUserFields } from "./EditUserFields";
import type { EditUserFormState } from "./types";
import styles from "./users.module.css";

export interface EditUserModalProps {
  onClose: () => void;
  form: EditUserFormState;
}

/** Change an account's name or email, or set a new password, in the Create user dialog's style. */
export function EditUserModal({ onClose, form }: EditUserModalProps) {
  const { submitting, mode } = form;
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
          <EditUserFields form={form} subtextClassName={modalStyles.modalSubtext} />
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
