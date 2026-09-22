"use client";

import { useState } from "react";
import Link from "next/link";
import { login } from "@/lib/api/auth.api";
import Header from "../components/header/header";
import AuthEdgeLines from "../components/auth/AuthEdgeLines";
import styles from "../components/auth/auth.module.css";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await login(email, password);
      if (res.success) {
        window.location.href = "/dashboard";
      } else {
        setError(res.error?.message || "Login failed. Please check your credentials.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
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
          <h1 className={styles.title}>Log In</h1>

          <form onSubmit={handleSubmit} className={styles.card}>
            {error && <div className={styles.errorBox}>{error}</div>}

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
                autoComplete="current-password"
                disabled={loading}
                className={styles.input}
              />
            </div>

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
