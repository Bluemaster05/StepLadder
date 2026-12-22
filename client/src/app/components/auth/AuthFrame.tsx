"use client";

import type { ReactNode } from "react";
import Header from "../header/header";
import AuthEdgeLines from "./AuthEdgeLines";
import styles from "./auth.module.css";

/** The signed-out page frame the login and register pages use, with a title over a card. */
export function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.pageContainer}>
      <Header variant="auth" />
      <AuthEdgeLines />
      <main className={styles.mainContent}>
        <div className={styles.cardWrapper}>
          <h1 className={styles.title}>{title}</h1>
          {children}
        </div>
      </main>
    </div>
  );
}

/** The arrow button the auth forms submit with. */
export function AuthSubmitButton({ children, disabled }: { children: ReactNode; disabled?: boolean }) {
  return (
    <button type="submit" className={styles.submitButton} disabled={disabled}>
      <span>{children}</span>
      <svg
        className={styles.arrow}
        width="28"
        height="12"
        viewBox="0 0 32 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <line x1="0" y1="6" x2="30" y2="6" />
        <polyline points="24 1 30 6 24 11" />
      </svg>
    </button>
  );
}
