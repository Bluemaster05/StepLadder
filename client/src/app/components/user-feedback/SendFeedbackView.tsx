"use client";

import pageWidth from "@/app/components/page-width/page-width.module.css";
import configStyles from "@/app/components/grader-configs/grader-configs.module.css";
import { FEEDBACK_TYPES, MAX_FEEDBACK_LENGTH, type SendFeedbackFormState } from "./types";
import styles from "./user-feedback.module.css";

export interface SendFeedbackViewProps {
  form: SendFeedbackFormState;
}

/** The form anyone signed in can use to send feedback about StepLadder. */
export function SendFeedbackView({ form }: SendFeedbackViewProps) {
  return (
    <div className={`${configStyles.container} ${pageWidth.narrow}`}>
      <div className={configStyles.titleWrapper}>
        <div className={configStyles.titleRow}>
          <h1 className={configStyles.title}>Send feedback</h1>
          <div className={configStyles.titleLine} aria-hidden="true" />
        </div>
        <p className={configStyles.subtitle}>
          Found a problem, or have an idea for StepLadder? Platform admins can see what you send, along
          with your name and email.
        </p>
      </div>

      {form.sent ? (
        <div className={configStyles.panel}>
          <p className={styles.sentMessage} role="status">
            Thanks, your feedback was sent.
          </p>
          <button type="button" className={configStyles.button} onClick={form.onSendAnother}>
            Send another
          </button>
        </div>
      ) : (
        <form
          className={`${configStyles.panel} ${styles.form}`}
          onSubmit={(e) => {
            e.preventDefault();
            form.onSubmit();
          }}
        >
          <fieldset className={styles.typeGroup}>
            <legend className={styles.legend}>What kind of feedback is it?</legend>
            {FEEDBACK_TYPES.map(({ type, label }) => (
              <label key={type} className={styles.typeOption}>
                <input
                  type="radio"
                  name="type"
                  value={type}
                  checked={form.type === type}
                  onChange={() => form.setType(type)}
                  required
                />
                {label}
              </label>
            ))}
          </fieldset>

          <label className={configStyles.field}>
            <span className={configStyles.label}>Your feedback</span>
            <textarea
              name="message"
              className={`${configStyles.textarea} ${styles.message}`}
              value={form.message}
              onChange={(e) => form.setMessage(e.target.value)}
              maxLength={MAX_FEEDBACK_LENGTH}
              rows={8}
              required
            />
            <span className={configStyles.hint}>
              For a bug, include what you were doing and what happened instead.
            </span>
          </label>

          {form.errorMessage && (
            <p className={styles.error} role="alert">
              {form.errorMessage}
            </p>
          )}

          <button
            type="submit"
            className={`${configStyles.button} ${configStyles.buttonPrimary} ${styles.submit}`}
            disabled={!form.canSubmit}
          >
            {form.submitting ? "Sending..." : "Send feedback"}
          </button>
        </form>
      )}
    </div>
  );
}
