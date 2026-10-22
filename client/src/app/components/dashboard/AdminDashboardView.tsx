"use client";

import styles from "@/app/(app)/dashboard/dashboard.module.css";

export interface AdminDashboardViewProps {
  userName: string;
}

/**
 * Home page for platform admins who don't teach. Admins have no courses, so it holds only
 * the greeting for now; the admin pages are in the sidebar.
 */
export function AdminDashboardView({ userName }: AdminDashboardViewProps) {
  return (
    <div className={styles.dashboardContainer}>
      <div className={styles.titleWrapper}>
        <h1 className={styles.title}>Hello, {userName}</h1>
        <div className={styles.titleUnderline} aria-hidden="true" />
      </div>
    </div>
  );
}
