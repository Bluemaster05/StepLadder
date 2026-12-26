"use client";

import { RosterRowSkeletons } from "./RosterRowSkeletons";
import { RailListSkeleton } from "@/app/components/assignment/AssignmentSkeletons";
import { LoadingText, Skeleton, useRevealClass } from "@/app/components/skeleton";
import { useState, type ReactNode } from "react";
import { AppLink } from "@/app/components/app-link";
import { AssignmentHeader } from "@/app/components/assignment/AssignmentHeader";
import {
  courseOptionLabel,
  plural,
  type AllStudentsRoleFilter,
  type RosterCourse,
  type RosterEnrollment,
  type RosterPerson,
} from "./types";
import { Pager, usePagedList } from "@/app/components/pager";
import { SearchableSelect } from "@/app/components/searchable-select";
import { RosterRow } from "./RosterRow";
import { StudentDetailsPanel, useRosterConfirmations } from "./StudentDetailsModal";
import assignmentStyles from "@/app/components/assignment/AssignmentPage.module.css";
import panelStyles from "@/app/components/dashboard/DashboardPanels.module.css";
import styles from "./Roster.module.css";
import { LoadError } from "@/app/components/load-error";

const ROLE_FILTERS: { value: AllStudentsRoleFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "student", label: "Students" },
  { value: "ta", label: "TAs" },
];

const PEOPLE_PAGE_SIZE = 25;

export interface AllStudentsViewProps {
  loading: boolean;
  /** Why what the page is about couldn't be loaded */
  loadError: string | null;
  onRetry: () => void;
  people: RosterPerson[];
  courses: RosterCourse[];
  /** Opens the add/invite modal; passes the active course filter if it is a course you teach */
  onOpenAddStudents?: (courseId?: number) => void;
  addStudentsModal?: ReactNode;
  /** Student <-> TA in one course you teach */
  onToggleTaRole?: (person: RosterPerson, enrollment: RosterEnrollment) => void;
  /** Removes them from one course you teach; resolves false when it failed */
  onRemoveMember?: (person: RosterPerson, enrollment: RosterEnrollment) => Promise<boolean | void> | void;
  isRemoving?: boolean;
  removeError?: string | null;
  /** Membership with a role change in flight */
  busyMembershipId?: number | null;
}

/** Sums a count over courses; null when any course's count is missing. */
function sumCounts(courses: RosterCourse[], pick: (course: RosterCourse) => number | null): number | null {
  const counts = courses.map(pick);
  return counts.some((count) => count === null)
    ? null
    : counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
}

/** Everyone in the courses you teach or TA, one row per person. */
export function AllStudentsView({
  loading,
  loadError,
  onRetry,
  people,
  courses,
  onOpenAddStudents,
  addStudentsModal,
  onToggleTaRole,
  onRemoveMember,
  isRemoving,
  removeError,
  busyMembershipId,
}: AllStudentsViewProps) {
  const reveal = useRevealClass(loading);
  const [search, setSearch] = useState("");
  // Rows expanded to show details; read from the latest list, so they show role changes as they happen
  const [expandedUserIds, setExpandedUserIds] = useState<Set<number>>(() => new Set());
  const confirmations = useRosterConfirmations({ onToggleTaRole, onRemoveMember, isRemoving, removeError });

  function toggleExpanded(userId: number) {
    setExpandedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }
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

  const { pageItems, pager, listRef } = usePagedList(visible, {
    pageSize: PEOPLE_PAGE_SIZE,
    resetKey: `${courseFilter} ${roleFilter} ${query}`,
  });

  const studentPeople = people.filter((p) => p.enrollments.some((e) => e.role === "student")).length;
  const taPeople = people.filter((p) => p.enrollments.some((e) => e.role === "ta")).length;
  const teacherCourses = courses.filter((course) => course.role === "teacher");
  const selectedTeacherCourseId =
    courseFilter !== "all"
      ? teacherCourses.find((course) => String(course.id) === courseFilter)?.id
      : undefined;
  const pending = sumCounts(teacherCourses, (course) => course.pendingCount);

  const roleCount = (filter: AllStudentsRoleFilter) =>
    filter === "all" ? people.length : filter === "student" ? studentPeople : taPeople;

  return (
    <div className={assignmentStyles.page}>
      <div className={assignmentStyles.mainColumn}>
        <AssignmentHeader
          courseLabel="All courses"
          courseTitle=""
          title="Students"
          isLoading={loading}
          meta={
            loading || loadError
              ? undefined
              : `${people.length} ${people.length === 1 ? "person" : "people"} across ${plural(courses.length, "course")}`
          }
          actions={
            loading ? (
              <Skeleton variant="block" width="181px" height="34px" />
            ) : !loadError && teacherCourses.length > 0 && onOpenAddStudents ? (
              <button
                type="button"
                className={styles.heroButton}
                onClick={() => onOpenAddStudents(selectedTeacherCourseId)}
              >
                + Add or invite students
              </button>
            ) : undefined
          }
        />

        <section className={`${panelStyles.stats} ${styles.stats}`} aria-label="Summary">
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Students</span>
            </div>
            <p className={panelStyles.statValue}>
              <LoadingText loading={loading}>{studentPeople}</LoadingText>
            </p>
            <p className={panelStyles.statSub}>Counted once across courses</p>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Teaching assistants</span>
            </div>
            <p className={panelStyles.statValue}>
              <LoadingText loading={loading}>{taPeople}</LoadingText>
            </p>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Courses</span>
            </div>
            <p className={panelStyles.statValue}>
              <LoadingText loading={loading}>{courses.length}</LoadingText>
            </p>
            <p className={panelStyles.statSub}>
              <LoadingText loading={loading} width="20ch">
                {teacherCourses.length} teaching · {courses.length - teacherCourses.length} as TA
              </LoadingText>
            </p>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Pending invites</span>
            </div>
            <p className={`${panelStyles.statValue} ${panelStyles.statValueAccent}`}>
              <LoadingText loading={loading}>{pending ?? "—"}</LoadingText>
            </p>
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
          <div className={styles.courseFilter}>
            <SearchableSelect
              inputClassName={styles.control}
              ariaLabel="Filter by course"
              placeholder="Search courses"
              value={courseFilter}
              allOption={{ value: "all", label: "All courses" }}
              options={courses.map((course) => ({
                value: String(course.id),
                label: courseOptionLabel(course),
              }))}
              emptyText="No courses match"
              onChange={setCourseFilter}
            />
          </div>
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
                <span className={styles.chipCount}><LoadingText loading={loading} width="2ch">{roleCount(filter.value)}</LoadingText></span>
              </button>
            ))}
          </div>
        </div>

        <div className={`${assignmentStyles.stepsList} ${reveal}`} ref={listRef}>
          {loading ? (
            <RosterRowSkeletons label="Loading students…" isExpandable />
          ) : loadError ? (
            <LoadError message={loadError} onRetry={onRetry} />
          ) : people.length === 0 ? (
            <div className={assignmentStyles.notice}>
              {courses.length === 0 ? "You aren't teaching any courses yet." : "No one is enrolled in your courses yet."}
            </div>
          ) : visible.length === 0 ? (
            <div className={assignmentStyles.notice}>No one matches your filters.</div>
          ) : (
            pageItems.map((person) => {
              const onlyTa = person.enrollments.every((e) => e.role === "ta");
              const expanded = expandedUserIds.has(person.userId);
              // Details list every course of yours they're in, not just the ones matching the filters
              const fullPerson = people.find((p) => p.userId === person.userId) ?? person;
              return (
                <RosterRow
                  key={person.userId}
                  title={person.name}
                  subtitle={person.email}
                  variant={onlyTa ? "ta" : "student"}
                  label={`${expanded ? "Hide" : "Show"} details for ${person.name}`}
                  onOpen={() => toggleExpanded(person.userId)}
                  expanded={expanded}
                  details={
                    <StudentDetailsPanel
                      person={fullPerson}
                      onToggleTaRole={confirmations.requestRoleChange}
                      onRemove={confirmations.requestRemove}
                      busyMembershipId={busyMembershipId}
                    />
                  }
                />
              );
            })
          )}
        </div>
        <Pager {...pager} label="Student pages" />
      </div>

      <aside className={assignmentStyles.rail}>
        <section className={assignmentStyles.panel} aria-label="Courses">
          <div className={assignmentStyles.panelHead}>
            <h2 className={assignmentStyles.panelTitle}>Course rosters</h2>
          </div>
          {loading && <RailListSkeleton label="Loading…" rowClassName={styles.courseRow} />}
          {!loading && courses.length === 0 && !loadError && (
            <p className={assignmentStyles.panelNote}>No courses yet.</p>
          )}
          {courses.map((course) => (
            <div key={course.id} className={styles.courseRow}>
              <AppLink href={`/${course.role}/courses/${course.id}`} className={styles.courseTitle}>
                {course.title}
              </AppLink>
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
              <AppLink href={`/${course.role}/courses/${course.id}/students`} className={styles.railLink}>
                {course.role === "teacher" ? "Manage roster →" : "View roster →"}
              </AppLink>
            </div>
          ))}
        </section>
      </aside>

      {confirmations.dialogs}
      {addStudentsModal}
    </div>
  );
}
