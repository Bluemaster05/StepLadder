"use client";

import { logout } from "@/lib/api/auth.api";
import styles from "./header.module.css";

export default function DashboardHeader() {
  async function handleLogout() {
    await logout();
    window.location.href = "/";
  }

  return (
    <header className={styles.header}>
      <div className={styles.container}>
        <a href="/dashboard" className={styles.logo}>
          LabSite
        </a>
        <nav className={styles.nav}>
          <a href="/dashboard" className={styles.active}>
            Dashboard
          </a>
          <button type="button" className={styles.link} onClick={handleLogout}>
            Log out
          </button>
        </nav>
      </div>
    </header>
  );
}
