"use client";

import { useEffect, useState } from "react";
import { getAssignments, type AssignmentResponseDto } from "@/lib/api/assignments.api";
import DashboardHeader from "@/app/dashboard/header/header";
import styles from "./page.module.css";

export default function StudentAssignmentsPage() {
  const [assignments, setAssignments] = useState<AssignmentResponseDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const res = await getAssignments();
      if (res.success && res.data) {
        setAssignments(res.data);
      } else {
        setError(res.error?.message ?? "Failed to load assignments");
      }
      setLoading(false);
    }
    void load();
  }, []);

  if (loading) {
    return (
      <div>
        <DashboardHeader />
        <main className={styles.container}>
          <p className={styles.muted}>Loading assignments…</p>
        </main>
      </div>
    );
  }

  return (
    <div>
      <DashboardHeader />
      <main className={styles.container}>
        <h1 className={styles.title}>My Assignments</h1>
        {error && <p className={styles.error}>{error}</p>}
        {assignments.length === 0 && !error && (
          <p className={styles.muted}>No assignments yet.</p>
        )}
        <ul className={styles.list}>
          {assignments.map((assignment) => (
            <li key={assignment.id}>
              <a href={`/student/assignments/${assignment.id}`} className={styles.card}>
                <div className={styles.cardMain}>
                  <span className={styles.cardTitle}>{assignment.title}</span>
                  {assignment.due_date && (
                    <span className={styles.cardMeta}>
                      Due {new Date(assignment.due_date).toLocaleDateString()}
                    </span>
                  )}
                </div>
                <span className={styles.cardMode}>{assignment.stepProgressionMode ?? "FREE"}</span>
              </a>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
