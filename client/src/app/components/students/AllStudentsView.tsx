"use client";

import { useState } from "react";
import Link from "next/link";
import { AssignmentHeader } from "@/app/components/assignment/AssignmentHeader";
import {
  enrollmentHref,
  plural,
  rosterInitials,
  type AllStudentsRoleFilter,
  type RosterCourse,
  type RosterPerson,
} from "./types";
import assignmentStyles from "@/app/components/assignment/AssignmentPage.module.css";
import panelStyles from "@/app/components/dashboard/DashboardPanels.module.css";
import styles from "./Roster.module.css";

const ROLE_FILTERS: { value: AllStudentsRoleFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "student", label: "Students" },
  { value: "ta", label: "TAs" },
];

export interface AllStudentsViewProps {
  loading: boolean;
  people: RosterPerson[];
  courses: RosterCourse[];
}

/** Sums a count over courses; null when any course's count is missing. */
function sumCounts(courses: RosterCourse[], pick: (course: RosterCourse) => number | null): number | null {
  const counts = courses.map(pick);
  return counts.some((count) => count === null)
    ? null
    : counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
}

/** Everyone in the courses you teach or TA, one row per person. */
export function AllStudentsView({ loading, people, courses }: AllStudentsViewProps) {
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState<AllStudentsRoleFilter>("all");

  const query = search.trim().toLowerCase();
  const visible = people.flatMap((person) => {
    const enrollments = person.enrollments.filter(
      (enrollment) =>
        (courseFilter === "all" || String(enrollment.courseId) === courseFilter) &&
        (roleFilter === "all" || enrollment.role === roleFilter)
    );
    if (enrollments.length === 0) return [];
    if (query && !person.name.toLowerCase().includes(query) && !person.email.toLowerCase().includes(query)) {
      return [];
    }
    return [{ ...person, enrollments }];
  });

  const studentPeople = people.filter((p) => p.enrollments.some((e) => e.role === "student")).length;
  const taPeople = people.filter((p) => p.enrollments.some((e) => e.role === "ta")).length;
  const teacherCourses = courses.filter((course) => course.role === "teacher");
  const pending = sumCounts(teacherCourses, (course) => course.pendingCount);
  const dash = loading ? "…" : "—";

  const roleCount = (filter: AllStudentsRoleFilter) =>
    filter === "all" ? people.length : filter === "student" ? studentPeople : taPeople;

  return (
    <div className={assignmentStyles.page}>
      <div className={assignmentStyles.mainColumn}>
        <AssignmentHeader
          courseLabel="All courses"
          courseTitle=""
          title="Students"
          meta={
            loading
              ? undefined
              : `${people.length} ${people.length === 1 ? "person" : "people"} across ${plural(courses.length, "course")}`
          }
        />

        <section className={`${panelStyles.stats} ${styles.stats}`} aria-label="Summary">
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Students</span>
            </div>
            <p className={panelStyles.statValue}>{loading ? dash : studentPeople}</p>
            <p className={panelStyles.statSub}>Counted once across courses</p>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Teaching assistants</span>
            </div>
            <p className={panelStyles.statValue}>{loading ? dash : taPeople}</p>
            <p className={panelStyles.statSub}>In at least one course</p>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Courses</span>
            </div>
            <p className={panelStyles.statValue}>{loading ? dash : courses.length}</p>
            <p className={panelStyles.statSub}>
              {teacherCourses.length} teaching · {courses.length - teacherCourses.length} as TA
            </p>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Pending invites</span>
            </div>
            <p className={`${panelStyles.statValue} ${panelStyles.statValueAccent}`}>
              {loading ? dash : (pending ?? "—")}
            </p>
            <p className={panelStyles.statSub}>Waiting to sign up</p>
          </div>
        </section>

        <div className={styles.toolbar}>
          <input
            type="search"
            className={styles.control}
            placeholder="Search by name or email"
            aria-label="Search students"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className={styles.control}
            aria-label="Filter by course"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
          >
            <option value="all">All courses</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </select>
          <div className={styles.chips} role="group" aria-label="Filter by role">
            {ROLE_FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                className={`${styles.chip} ${roleFilter === filter.value ? styles.chipActive : ""}`}
                aria-pressed={roleFilter === filter.value}
                onClick={() => setRoleFilter(filter.value)}
              >
                {filter.label}
                {!loading && <span className={styles.chipCount}>{roleCount(filter.value)}</span>}
              </button>
            ))}
          </div>
        </div>

        <div className={assignmentStyles.stepsList}>
          {loading ? (
            <div className={assignmentStyles.notice}>Loading students…</div>
          ) : people.length === 0 ? (
            <div className={assignmentStyles.notice}>
              {courses.length === 0 ? "You aren't teaching any courses yet." : "No one is enrolled in your courses yet."}
            </div>
          ) : visible.length === 0 ? (
            <div className={assignmentStyles.notice}>No one matches your filters.</div>
          ) : (
            visible.map((person) => {
              const onlyTa = person.enrollments.every((e) => e.role === "ta");
              return (
                <div key={person.userId} className={`${assignmentStyles.stepCard} ${styles.row}`}>
                  <span className={`${styles.avatar} ${onlyTa ? styles.avatarTa : ""}`} aria-hidden="true">
                    {rosterInitials(person.name || person.email)}
                  </span>
                  <div className={styles.rowMain}>
                    <span className={styles.rowTitle}>{person.name}</span>
                    <span className={styles.rowMeta}>{person.email}</span>
                  </div>
                  <div className={styles.tags}>
                    {person.enrollments.map((enrollment) => {
                      const isTa = enrollment.role === "ta";
                      return (
                        <Link
                          key={enrollment.courseId}
                          href={enrollmentHref(person.userId, enrollment)}
                          className={`${styles.tag} ${isTa ? styles.tagTa : ""}`}
                          title={
                            isTa
                              ? `${enrollment.courseTitle} roster`
                              : `${person.name}'s grades in ${enrollment.courseTitle}`
                          }
                        >
                          <span className={styles.tagTitle}>{enrollment.courseTitle}</span>
                          {isTa && <span className={styles.tagRole}>TA</span>}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <aside className={assignmentStyles.rail}>
        <section className={assignmentStyles.panel} aria-label="Courses">
          <div className={assignmentStyles.panelHead}>
            <h2 className={assignmentStyles.panelTitle}>Course rosters</h2>
          </div>
          {courses.length === 0 && (
            <p className={assignmentStyles.panelNote}>{loading ? "Loading…" : "No courses yet."}</p>
          )}
          {courses.map((course) => (
            <div key={course.id} className={styles.courseRow}>
              <Link href={`/${course.role}/courses/${course.id}`} className={styles.courseTitle}>
                {course.title}
              </Link>
              <p className={styles.courseMeta}>
                {[
                  course.label,
                  course.studentCount !== null ? plural(course.studentCount, "student") : "",
                  course.taCount !== null ? plural(course.taCount, "TA") : "",
                  course.pendingCount ? `${course.pendingCount} pending` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <Link href={`/${course.role}/courses/${course.id}/students`} className={styles.railLink}>
                {course.role === "teacher" ? "Manage roster →" : "View roster →"}
              </Link>
            </div>
          ))}
        </section>
      </aside>
    </div>
  );
}
