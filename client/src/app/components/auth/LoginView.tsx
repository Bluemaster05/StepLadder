"use client";

import Link from "next/link";
import Header from "../header/header";
import AuthEdgeLines from "./AuthEdgeLines";
import type { LoginFormState } from "./types";
import styles from "./auth.module.css";

export interface LoginViewProps {
  form: LoginFormState;
}

export function LoginView({ form }: LoginViewProps) {
  const {
    email,
    setEmail,
    password,
    setPassword,
    error,
    loading,
    handleSubmit,
  } = form;

  return (
    <div className={styles.pageContainer}>
      <Header variant="auth" />
      <AuthEdgeLines />

      <main className={styles.mainContent}>
        <div className={styles.cardWrapper}>
          <h1 className={styles.title}>Log In</h1>

          <form onSubmit={handleSubmit} className={styles.card}>
            {error && (
              <div className={styles.errorBox} role="alert">
                {error}
              </div>
            )}

            <div className={styles.field}>
              <label htmlFor="email" className={styles.label}>
                Email:
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                maxLength={255}
                disabled={loading}
                className={styles.input}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="password" className={styles.label}>
                Password:
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                maxLength={128}
                disabled={loading}
                className={styles.input}
              />
            </div>
            <Link href="/forgot-password" className={styles.inlineLink}>
              Forgot password?
            </Link>

            <div className={styles.actions}>
              <button type="submit" className={styles.submitButton} disabled={loading}>
                <span>{loading ? "Logging in..." : "Log In"}</span>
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

              <Link href="/register" className={styles.switchLink}>
                Create account
              </Link>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
