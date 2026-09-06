"use client";

import { useEffect, useState } from "react";
import { use } from "react";
import { getCourseById, type CourseResponseDto } from "@/lib/api/courses.api";
import { getAssignments, type AssignmentResponseDto } from "@/lib/api/assignments.api";
import DashboardHeader from "@/app/dashboard/header/header";
import RoleBadge from "@/app/components/RoleBadge/RoleBadge";
import styles from "./page.module.css";

export default function StudentCourseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const courseId = Number(id);

  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [assignments, setAssignments] = useState<AssignmentResponseDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const [courseRes, assignmentsRes] = await Promise.all([
        getCourseById(courseId),
        getAssignments(courseId),
      ]);

      if (!courseRes.success || !courseRes.data) {
        setError(courseRes.error?.message ?? "Course not found");
        setLoading(false);
        return;
      }

      setCourse(courseRes.data);
      if (assignmentsRes.success && assignmentsRes.data) {
        setAssignments(assignmentsRes.data);
      }
      setLoading(false);
    }
    void load();
  }, [courseId]);

  if (loading) {
    return (
      <div>
        <DashboardHeader />
        <main className={styles.container}>
          <p className={styles.muted}>Loading course…</p>
        </main>
      </div>
    );
  }

  if (error || !course) {
    return (
      <div>
        <DashboardHeader />
        <main className={styles.container}>
          <a href="/student/courses" className={styles.back}>← All Courses</a>
          <p className={styles.error}>{error || "Course not found"}</p>
        </main>
      </div>
    );
  }

  return (
    <div>
      <DashboardHeader />
      <main className={styles.container}>
        <a href="/student/courses" className={styles.back}>← All Courses</a>

        {/* Course Header */}
        <div className={styles.courseHeader}>
          <div className={styles.courseBadgeRow}>
            {course.sequence_number && (
              <span className={styles.courseCode}>CS {course.sequence_number}</span>
            )}
            <RoleBadge role={course.role} />
            {(course.semester || course.year) && (
              <span className={styles.termBadge}>
                {[course.semester, course.year].filter(Boolean).join(" ")}
              </span>
            )}
          </div>
          <h1 className={styles.title}>{course.title}</h1>
        </div>

        {/* Course Assignments */}
        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Assignments</h2>
            <span className={styles.countBadge}>{assignments.length}</span>
          </div>

          {assignments.length === 0 ? (
            <div className={styles.emptyCard}>
              <p className={styles.muted}>No assignments posted for this course yet.</p>
            </div>
          ) : (
            <ul className={styles.assignmentList}>
              {assignments.map((assignment) => (
                <li key={assignment.id}>
                  <a
                    href={`/student/assignments/${assignment.id}`}
                    className={styles.assignmentCard}
                  >
                    <div className={styles.assignmentMain}>
                      <span className={styles.assignmentTitle}>{assignment.title}</span>
                      {assignment.due_date && (
                        <span className={styles.assignmentDueDate}>
                          Due {new Date(assignment.due_date).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    <div className={styles.assignmentMeta}>
                      <span className={styles.modeBadge}>
                        {assignment.stepProgressionMode ?? "FREE"}
                      </span>
                      <span className={styles.arrow}>→</span>
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}

