"use client";

import runStyles from "@/app/components/grading-runs/grading-runs.module.css";
import { EditUserFields } from "./EditUserFields";
import type { EditRoleFormState, EditUserFormState } from "./types";
import styles from "./users.module.css";

export interface UserFieldEditorProps {
  form: EditUserFormState | EditRoleFormState;
  onCancel: () => void;
}

/** One field of a user's page being changed in place, with Save and Cancel. */
export function UserFieldEditor({ form, onCancel }: UserFieldEditorProps) {
  const { submitting } = form;

  return (
    <form
      className={styles.fieldEditor}
      onSubmit={(e) => {
        e.preventDefault();
        form.onSubmit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !submitting) onCancel();
      }}
    >
      {form.mode === "role" ? (
        <>
          <label className={runStyles.field}>
            Account type
            <select
              className={runStyles.select}
              value={form.accountType}
              onChange={(e) => {
                const option = form.options.find((o) => o.type === e.target.value);
                if (option) form.setAccountType(option.type);
              }}
              autoFocus
            >
              {form.options.map((option) => (
                <option key={option.type} value={option.type}>
                  {option.label}
                  {option.current ? " (current)" : ""}
                </option>
              ))}
            </select>
          </label>
          {(form.conflict ?? form.errorMessage) && (
            <p className={`${runStyles.notice} ${runStyles.errorText}`} role="alert">
              {form.conflict ?? form.errorMessage}
            </p>
          )}
        </>
      ) : (
        <EditUserFields form={form} subtextClassName={runStyles.notice} />
      )}

      <div className={styles.fieldEditorActions}>
        <button
          type="submit"
          className={`${runStyles.button} ${runStyles.buttonPrimary}`}
          disabled={submitting || !form.canSubmit}
        >
          {submitting ? "Saving..." : "Save"}
        </button>
        <button type="button" className={runStyles.button} onClick={onCancel} disabled={submitting}>
          Cancel
        </button>
      </div>
    </form>
  );
}
