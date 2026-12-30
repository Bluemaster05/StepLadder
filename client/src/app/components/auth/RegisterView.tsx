"use client";

import Link from "next/link";
import Header from "../header/header";
import AuthEdgeLines from "./AuthEdgeLines";
import { AuthFrame } from "./AuthFrame";
import type { RegisterFormState } from "./types";
import styles from "./auth.module.css";
import { MIN_PASSWORD_LENGTH } from "@/lib/passwordRules";

export interface RegisterViewProps {
  form: RegisterFormState;
}

export function RegisterView({ form }: RegisterViewProps) {
  const {
    firstName,
    setFirstName,
    lastName,
    setLastName,
    email,
    setEmail,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    error,
    verifyMessage,
    loading,
    handleSubmit,
  } = form;

  if (verifyMessage) {
    return (
      <AuthFrame title="Check your email">
        <div className={styles.card}>
          <div className={styles.successBox} role="status">
            {verifyMessage}
          </div>
          <div className={styles.actions}>
            <Link href="/login" className={styles.switchLink}>
              Log in
            </Link>
          </div>
        </div>
      </AuthFrame>
    );
  }

  return (
    <div className={styles.pageContainer}>
      <Header variant="auth" />
      <AuthEdgeLines />

      <main className={styles.mainContent}>
        <div className={styles.cardWrapper}>
          <h1 className={styles.title}>Create Account</h1>

          <form onSubmit={handleSubmit} className={styles.card}>
            {error && (
              <div className={styles.errorBox} role="alert">
                {error}
              </div>
            )}

            <div className={styles.field}>
              <label htmlFor="firstName" className={styles.label}>
                First Name:
              </label>
              <input
                id="firstName"
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                autoComplete="given-name"
                maxLength={100}
                disabled={loading}
                className={styles.input}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="lastName" className={styles.label}>
                Last Name:
              </label>
              <input
                id="lastName"
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                autoComplete="family-name"
                maxLength={100}
                disabled={loading}
                className={styles.input}
              />
            </div>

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
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                disabled={loading}
                className={styles.input}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="confirmPassword" className={styles.label}>
                Re-enter password:
              </label>
              <input
                id="confirmPassword"
                type="password"
                required
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={128}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                disabled={loading}
                className={styles.input}
              />
            </div>

            <div className={styles.actions}>
              <button type="submit" className={styles.submitButton} disabled={loading}>
                <span>{loading ? "Creating account..." : "Create Account"}</span>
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

              <Link href="/login" className={styles.switchLink}>
                Already have an account? Log in
              </Link>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
