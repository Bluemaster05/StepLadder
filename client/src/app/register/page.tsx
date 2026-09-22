"use client";

import { useState } from "react";
import Link from "next/link";
import { register, login } from "@/lib/api/auth.api";
import Header from "../components/header/header";
import AuthEdgeLines from "../components/auth/AuthEdgeLines";
import styles from "../components/auth/auth.module.css";

export default function RegisterPage() {
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters long");
      return;
    }

    setLoading(true);

    try {
      const regRes = await register(email, password);
      if (!regRes.success) {
        setError(regRes.error?.message || "Registration failed. Please try again.");
        return;
      }

      // Automatically log the user in upon successful account creation
      const loginRes = await login(email, password);
      if (loginRes.success) {
        window.location.href = "/dashboard";
      } else {
        window.location.href = "/login";
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong during registration");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.pageContainer}>
      <Header variant="auth" />
      <AuthEdgeLines />

      <main className={styles.mainContent}>
        <div className={styles.cardWrapper}>
          <h1 className={styles.title}>Create Account</h1>

          <form onSubmit={handleSubmit} className={styles.card}>
            {error && <div className={styles.errorBox}>{error}</div>}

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
