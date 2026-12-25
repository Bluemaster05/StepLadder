"use client";

import { useState } from "react";
import { AppLink } from "@/app/components/app-link";
import { AssignmentHeader } from "@/app/components/assignment/AssignmentHeader";
import { Pager, usePagedList } from "@/app/components/pager";
import { SearchableSelect } from "@/app/components/searchable-select";
import { StepStatusPill } from "@/app/components/assignment/StepCard";
import { InfoTip, TIPS } from "@/app/components/tooltip";
import {
  assignmentHref,
  dueLabel,
  isDueWithinWeek,
  isPastDue,
  matchesStatus,
  opensLabel,
  sortAssignments,
  type AssignmentListCourse,
  type AssignmentListItem,
  type AssignmentStatusFilter,
} from "./types";
import assignmentStyles from "@/app/components/assignment/AssignmentPage.module.css";
import panelStyles from "@/app/components/dashboard/DashboardPanels.module.css";
import styles from "./AssignmentsList.module.css";
import { LoadError } from "@/app/components/load-error";

const STATUS_FILTERS: { value: AssignmentStatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "upcoming", label: "Upcoming" },
  { value: "past", label: "Past due" },
  { value: "draft", label: "Not published" },
];

const ASSIGNMENTS_PAGE_SIZE = 25;

export interface AssignmentsListViewProps {
  /** Null until the browser's date is known */
  today: Date | null;
  loading: boolean;
  /** Why what the page is about couldn't be loaded */
  loadError: string | null;
  onRetry: () => void;
  assignments: AssignmentListItem[];
  courses: AssignmentListCourse[];
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** Every assignment across the courses this teacher teaches or TAs, in one list. */
export function AssignmentsListView({
  today,
  loading,
  loadError,
  onRetry,
  assignments,
  courses,
}: AssignmentsListViewProps) {
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<AssignmentStatusFilter>("all");

  const query = search.trim().toLowerCase();
  const visible = sortAssignments(
    assignments.filter(
      (item) =>
        (courseFilter === "all" || String(item.courseId) === courseFilter) &&
        matchesStatus(item, statusFilter, today) &&
        (!query ||
          item.title.toLowerCase().includes(query) ||
          item.courseTitle.toLowerCase().includes(query))
    ),
    today
  );

  const { pageItems, pager, listRef } = usePagedList(visible, {
    pageSize: ASSIGNMENTS_PAGE_SIZE,
    resetKey: `${courseFilter} ${statusFilter} ${query}`,
  });

  const published = assignments.filter((item) => item.published);
  const dueThisWeek = today ? published.filter((item) => isDueWithinWeek(item, today)).length : 0;
  const counts = assignments.map((item) => item.toGrade);
  const toGrade = counts.some((count) => count === null)
    ? null
    : counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
  const dash = loading ? "…" : "—";

  return (
    <div className={assignmentStyles.page}>
      <div className={assignmentStyles.mainColumn}>
        <AssignmentHeader
          courseLabel="All courses"
          courseTitle=""
          title="Assignments"
          meta={
            loading || loadError
              ? undefined
              : `${plural(assignments.length, "assignment")} across ${plural(courses.length, "course")}`
          }
        />

        <section className={`${panelStyles.stats} ${styles.stats}`} aria-label="Summary">
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Assignments</span>
            </div>
            <p className={panelStyles.statValue}>{loading ? dash : assignments.length}</p>
            <p className={panelStyles.statSub}>{plural(courses.length, "course")}</p>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Published</span>
            </div>
            <p className={panelStyles.statValue}>{loading ? dash : published.length}</p>
            <p className={panelStyles.statSub}>{assignments.length - published.length} not published</p>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Due this week</span>
            </div>
            <p className={panelStyles.statValue}>{loading || !today ? dash : dueThisWeek}</p>
            <p className={panelStyles.statSub}>Published, next 7 days</p>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span className={panelStyles.statLabel}>
                To grade
                <InfoTip label="To grade">{TIPS.needsGrading}</InfoTip>
              </span>
            </div>
            <p className={`${panelStyles.statValue} ${panelStyles.statValueAccent}`}>{toGrade ?? dash}</p>
            {courses.length > 0 ? (
              <AppLink href="/teacher/grader" className={panelStyles.statLink}>
                Open grader
              </AppLink>
            ) : (
              <p className={panelStyles.statSub}>Across all courses</p>
            )}
          </div>
        </section>

        <div className={styles.toolbar}>
          <input
            type="search"
            className={styles.control}
            placeholder="Search assignments or courses"
            aria-label="Search assignments"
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
                label: [course.title, course.label].filter(Boolean).join(" · "),
              }))}
              emptyText="No courses match"
              onChange={setCourseFilter}
            />
          </div>
          <div className={styles.chips} role="group" aria-label="Filter by status">
            {STATUS_FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                className={`${styles.chip} ${statusFilter === filter.value ? styles.chipActive : ""}`}
                aria-pressed={statusFilter === filter.value}
                onClick={() => setStatusFilter(filter.value)}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        <div className={assignmentStyles.stepsList} ref={listRef}>
          {loading ? (
            <div className={assignmentStyles.notice}>Loading assignments…</div>
          ) : loadError ? (
            <LoadError message={loadError} onRetry={onRetry} />
          ) : assignments.length === 0 ? (
            <div className={assignmentStyles.notice}>No assignments in your courses yet.</div>
          ) : visible.length === 0 ? (
            <div className={assignmentStyles.notice}>No assignments match your filters.</div>
          ) : (
            pageItems.map((item) => {
              const pastDue = today !== null && item.published && isPastDue(item, today);
              return (
                <div key={item.id} className={`${assignmentStyles.stepCard} ${styles.row}`}>
                  <AppLink href={assignmentHref(item)} className={styles.rowMain}>
                    <span className={styles.rowTitle}>{item.title}</span>
                    <span className={styles.rowMeta}>
                      {[item.courseTitle, opensLabel(item)].filter(Boolean).join(" · ")} ·{" "}
                      <span className={pastDue ? styles.pastDue : undefined}>{dueLabel(item, today)}</span>
                    </span>
                  </AppLink>
                  <div className={styles.rowRight}>
                    {item.toGrade !== null && item.toGrade > 0 && (
                      <AppLink href={`${assignmentHref(item)}/grader`} className={styles.gradeLink}>
                        {item.toGrade} to grade
                      </AppLink>
                    )}
                    <StepStatusPill
                      status={
                        item.published && item.opensAt
                          ? { label: "Scheduled", variant: "plain" }
                          : item.published && item.isClosed
                          ? { label: "Closed", variant: "plain" }
                          : item.published
                          ? { label: "Published", variant: "done" }
                          : { label: "Not published", variant: "plain" }
                      }
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
        <Pager {...pager} label="Assignment pages" />
      </div>

      <aside className={assignmentStyles.rail}>
        <section className={assignmentStyles.panel} aria-label="Courses">
          <div className={assignmentStyles.panelHead}>
            <h2 className={assignmentStyles.panelTitle}>Courses</h2>
          </div>
          {courses.length === 0 && !loadError && (
            <p className={assignmentStyles.panelNote}>{loading ? "Loading…" : "No courses yet."}</p>
          )}
          {courses.map((course) => (
            <div key={course.id} className={styles.courseRow}>
              <AppLink href={`/${course.role}/courses/${course.id}`} className={styles.courseTitle}>
                {course.title}
              </AppLink>
              <p className={styles.courseMeta}>
                {[course.label, plural(course.assignmentCount, "assignment")].filter(Boolean).join(" · ")}
              </p>
              <AppLink href={`/courses/${course.id}/grader`} className={styles.courseGrader}>
                {course.toGrade ? `Grade ${course.toGrade} →` : "Open grader →"}
              </AppLink>
            </div>
          ))}
        </section>
      </aside>
    </div>
  );
}
