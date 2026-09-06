"use client";

import { useEffect, useState } from "react";
import { getCourses, type CourseResponseDto } from "@/lib/api/courses.api";
import DashboardHeader from "@/app/dashboard/header/header";
import RoleBadge from "@/app/components/RoleBadge/RoleBadge";
import styles from "./page.module.css";

export default function StudentCoursesPage() {
  const [courses, setCourses] = useState<CourseResponseDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const res = await getCourses();
      if (res.success && res.data) {
        setCourses(res.data);
      } else {
        setError(res.error?.message ?? "Failed to load courses");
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
          <p className={styles.muted}>Loading courses…</p>
        </main>
      </div>
    );
  }

  return (
    <div>
      <DashboardHeader />
      <main className={styles.container}>
        <div className={styles.headerRow}>
          <div>
            <h1 className={styles.title}>My Courses</h1>
            <p className={styles.subtitle}>Select a course to view its assignments and details.</p>
          </div>
        </div>

        {error && <p className={styles.error}>{error}</p>}
        {courses.length === 0 && !error && (
          <p className={styles.muted}>You are not currently enrolled in any courses.</p>
        )}

        <div className={styles.grid}>
          {courses.map((course) => (
            <a key={course.id} href={`/student/courses/${course.id}`} className={styles.card}>
              <div className={styles.cardHeader}>
                <span className={styles.courseCode}>
                  {course.sequence_number ? `CS ${course.sequence_number}` : "Course"}
                </span>
                <div className={styles.badgeGroup}>
                  <RoleBadge role={course.role} />
                  {(course.semester || course.year) && (
                    <span className={styles.termBadge}>
                      {[course.semester, course.year].filter(Boolean).join(" ")}
                    </span>
                  )}
                </div>
              </div>
              <h2 className={styles.courseTitle}>{course.title}</h2>
              <div className={styles.cardFooter}>
                <span className={styles.viewLink}>View Course →</span>
              </div>
            </a>
          ))}
        </div>
      </main>
    </div>
  );
}

