"use client";

import Link from "next/link";
import { AuthFrame } from "./AuthFrame";
import type { EmailLinkState } from "./types";
import styles from "./auth.module.css";

export interface EmailLinkViewProps {
  title: string;
  state: EmailLinkState;
  /** Where to go next, e.g. the dashboard */
  continueHref: string;
  continueLabel: string;
}

/** The result of a one-click link from an email, such as verifying an email address. */
export function EmailLinkView({ title, state, continueHref, continueLabel }: EmailLinkViewProps) {
  return (
    <AuthFrame title={title}>
      <div className={styles.card} aria-live="polite">
        {state.status === "working" && <p className={styles.intro}>{state.message}</p>}
        {state.status === "done" && (
          <div className={styles.successBox} role="status">
            {state.message}
          </div>
        )}
        {state.status === "failed" && (
          <div className={styles.errorBox} role="alert">
            {state.message}
          </div>
        )}
        {state.status !== "working" && (
          <div className={styles.actions}>
            <Link href={continueHref} className={styles.submitButton}>
              {continueLabel}
            </Link>
          </div>
        )}
      </div>
    </AuthFrame>
  );
}
