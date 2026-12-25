"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import ThemeToggle from "@/app/components/ThemeToggle";
import Wordmark from "@/app/components/header/Wordmark";
import { LogOutIcon, ProfileIcon, SettingsIcon } from "@/app/components/header/icons";
import {
  getActiveAssignmentId,
  getActiveCourseId,
  latestTeachingTerm,
  type CurrentAssignmentInfo,
  type ShellCourse,
  type ShellUser,
} from "./types";
import { useCollapsedNavSections } from "./useCollapsedNavSections";
import styles from "@/app/(app)/layout.module.css";

const ASSIGNMENTS_HREF = "/teacher/assignments";
const STUDENTS_HREF = "/teacher/students";
const SEND_FEEDBACK_HREF = "/feedback";
const ADMIN_FEEDBACK_HREF = "/admin/feedback";

interface NavEntry {
  key: string;
  active: boolean;
  node: ReactNode;
}

interface NavSectionData {
  id: string;
  label: string;
  items: NavEntry[];
  /** Indents items behind a subtle tree-line (used for My courses) */
  nested?: boolean;
  /** Shown when the section is open but has nothing in it */
  empty?: ReactNode;
}

function NavGlyph({ children }: { children: ReactNode }) {
  return (
    <span className={styles.navIcon}>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {children}
      </svg>
    </span>
  );
}

/** Courses the sidebar lists before "Show all" */
const SIDEBAR_COURSES = 8;

export interface AppShellProps {
  pathname: string;
  user: ShellUser;
  userCourses: ShellCourse[];
  /** The user has at least one archived course, so the sidebar links to Archived courses */
  hasArchivedCourses: boolean;
  /** This server collects feedback: everyone gets a link to send it, platform admins one to read it */
  feedbackEnabled: boolean;
  currentAssignmentInfo: CurrentAssignmentInfo | null;
  onLogout: () => void;
  /** Opens the dialog for changing your own name */
  onEditProfile: () => void;
  /** Shown above the page, e.g. the verify-email banner */
  banner?: ReactNode;
  appVersion: string;
  children: ReactNode;
}

export function AppShell({
  pathname,
  user,
  userCourses,
  hasArchivedCourses,
  feedbackEnabled,
  currentAssignmentInfo,
  onLogout,
  onEditProfile,
  banner,
  appVersion,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { collapsed, toggle: toggleSection } = useCollapsedNavSections();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [showAllCourses, setShowAllCourses] = useState(false);

  const initials =
    `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase() ||
    user.name.charAt(0).toUpperCase();
  const accountLabel = user.roles
    .map((role) => (role === "platform_admin" ? "Admin" : role.charAt(0).toUpperCase() + role.slice(1)))
    .join(", ");

  // Active role detection from path or user profile
  const roleFromPath = pathname.startsWith("/teacher")
    ? "teacher"
    : pathname.startsWith("/ta")
      ? "ta"
      : pathname.startsWith("/student")
        ? "student"
        : user.roles.includes("teacher")
          ? "teacher"
          : "student";

  // Staff pages (grading runs, grader configs) are for teachers and platform admins
  const isTeacherUser = pathname.startsWith("/teacher") || user.isStaff;
  // Admins who don't teach have no courses: their own dashboard, and no Courses menu
  const isAdminOnly =
    user.roles.includes("platform_admin") && !user.roles.includes("teacher");
  // Teachers (including teacher admins) -> /teacher/dashboard; admins -> /admin/dashboard;
  // students & TAs -> /student/dashboard
  const dashboardHref = isAdminOnly
    ? "/admin/dashboard"
    : isTeacherUser
      ? "/teacher/dashboard"
      : "/student/dashboard";

  // Breadcrumb segments & active course/assignment detection
  const isDashboard =
    pathname === "/dashboard" ||
    pathname.endsWith("/dashboard");

  // Grading runs: teachers see their courses; TAs see the courses they TA
  const gradingRunsHref = isTeacherUser
    ? "/teacher/grading-runs"
    : userCourses.some((c) => c.role === "ta")
      ? "/ta/grading-runs"
      : null;
  // A submission's page shows its runs, so it sits under grading runs
  const submissionIdMatch = pathname.match(/^\/(?:teacher|ta)\/submissions\/(\d+)/);
  const isGradingRuns = pathname.includes("/grading-runs") || submissionIdMatch !== null;
  // Grader configs are for teachers (and platform admins) only
  const graderConfigsHref = isTeacherUser ? "/teacher/grader-configs" : null;
  const isGraderConfigs = pathname.startsWith("/teacher/grader-configs");
  // The grading playground is for teachers, so admins only get it if they teach
  const playgroundHref = isTeacherUser && !isAdminOnly ? "/teacher/playground" : null;
  const isPlayground = pathname.startsWith("/teacher/playground");
  const labRunMatch = pathname.match(/^\/teacher\/playground\/\d+\/runs\/(\d+)/);
  const runIdMatch = pathname.match(/\/grading-runs\/(\d+)/);
  // Logs are for platform admins only
  const logsHref = user.roles.includes("platform_admin") ? "/teacher/logs" : null;
  const isLogs = pathname.startsWith("/teacher/logs");
  const requestLogIdMatch = pathname.match(/\/logs\/requests\/(\d+)/);
  // So are response times and server load
  const performanceHref = user.roles.includes("platform_admin") ? "/teacher/performance" : null;
  const isPerformance = pathname.startsWith("/teacher/performance");
  // So is managing user accounts
  const usersHref = user.roles.includes("platform_admin") ? "/teacher/users" : null;
  const isUsers = pathname.startsWith("/teacher/users");
  // And platform jobs
  const jobsHref = user.roles.includes("platform_admin") ? "/teacher/jobs" : null;
  const isJobs = pathname.startsWith("/teacher/jobs");
  // And the mail server and the emails the app sends
  const emailHref = user.roles.includes("platform_admin") ? "/teacher/email" : null;
  const isEmail = pathname.startsWith("/teacher/email");
  // Storage: the whole platform for admins, their own for teachers
  const storageHref = user.roles.includes("platform_admin")
    ? "/teacher/storage"
    : isTeacherUser
      ? "/teacher/storage/mine"
      : null;
  const isStorage = pathname.startsWith("/teacher/storage");
  // Moving courses and labs between servers is for teachers: admins have none of their own
  const transferHref = isTeacherUser && !isAdminOnly ? "/teacher/transfer" : null;
  const isTransfer = pathname.startsWith("/teacher/transfer");
  // Feedback about StepLadder: anyone can send it, platform admins read it
  const isSendFeedback = pathname === SEND_FEEDBACK_HREF;
  const isAdminFeedback = pathname === ADMIN_FEEDBACK_HREF;
  // Every assignment across the courses a teacher teaches or TAs
  const isAssignmentsList = pathname === ASSIGNMENTS_HREF;
  // Everyone in those courses
  const isStudentsList = pathname === STUDENTS_HREF;

  const activeCourseId = getActiveCourseId(pathname);

  const activeAssignmentId = getActiveAssignmentId(pathname);

  const effectiveCourseId = activeCourseId ?? (activeAssignmentId ? currentAssignmentInfo?.courseId ?? null : null);
  const currentCourse = effectiveCourseId
    ? userCourses.find((c) => c.id === effectiveCourseId)
    : null;

  const isStaffAssignmentPage = /^\/(teacher|ta)\/courses\/\d+\/assignments\/\d+$/.test(pathname);
  const showWorkspaceMeta = isDashboard && pathname.startsWith("/teacher");
  const teachingTerm = latestTeachingTerm(userCourses);

  const closeMobile = () => setMobileOpen(false);

  // Escape closes the account menu first, then the phone menu
  useEffect(() => {
    if (!userMenuOpen && !mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (userMenuOpen) setUserMenuOpen(false);
      else setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [userMenuOpen, mobileOpen]);

  const navLink = (
    key: string,
    href: string,
    label: string,
    active: boolean,
    icon: ReactNode,
  ): NavEntry => ({
    key,
    active,
    node: (
      <Link
        href={href}
        onClick={closeMobile}
        className={`${styles.navItem} ${active ? styles.navItemActive : ""}`}
        aria-current={active ? "page" : undefined}
      >
        <NavGlyph>{icon}</NavGlyph>
        {label}
      </Link>
    ),
  });

  const workspaceItems: NavEntry[] = [
    navLink("overview", dashboardHref, "Overview", isDashboard, (
      <>
        <rect x="3" y="3" width="7" height="9" rx="1" />
        <rect x="14" y="3" width="7" height="5" rx="1" />
        <rect x="14" y="12" width="7" height="9" rx="1" />
        <rect x="3" y="16" width="7" height="5" rx="1" />
      </>
    )),
  ];
  if (isTeacherUser && !isAdminOnly) {
    workspaceItems.push(
      navLink("assignments", ASSIGNMENTS_HREF, "Assignments", isAssignmentsList, (
        <>
          <rect x="5" y="4" width="14" height="17" rx="2" />
          <path d="M9 4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1H9z" />
          <line x1="9" y1="11" x2="15" y2="11" />
          <line x1="9" y1="16" x2="15" y2="16" />
        </>
      )),
      navLink("students", STUDENTS_HREF, "Students", isStudentsList, (
        <>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" />
        </>
      )),
    );
  }

  if (feedbackEnabled) {
    workspaceItems.push(
      navLink("send-feedback", SEND_FEEDBACK_HREF, "Send feedback", isSendFeedback, (
        <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      )),
    );
  }

  // A long list starts with the first few, plus the course you are in
  const isLongCourseList = userCourses.length > SIDEBAR_COURSES + 1;
  const sidebarCourses =
    isLongCourseList && !showAllCourses
      ? userCourses.filter((course, index) => index < SIDEBAR_COURSES || course.id === effectiveCourseId)
      : userCourses;
  const courseItems: NavEntry[] = sidebarCourses.map((course) => {
    const isActive = course.id === effectiveCourseId;
    const courseRole = course.role || roleFromPath;
    return {
      key: `course-${course.id}`,
      active: isActive,
      node: (
        <Link
          href={`/${courseRole}/courses/${course.id}`}
          onClick={closeMobile}
          title={course.title}
          className={`${styles.courseSubItem} ${isActive ? styles.courseSubItemActive : ""}`}
          aria-current={isActive ? "page" : undefined}
        >
          <span className={styles.courseSubItemLabel}>{course.title}</span>
        </Link>
      ),
    };
  });

  const isArchivedCourses = pathname === "/courses/archived";
  // Archived courses gets a link once there is one, and keeps it while you are on that page
  const showArchivedLink = hasArchivedCourses || isArchivedCourses;
  const coursesSectionItems: NavEntry[] = [
    ...(courseItems.length > 0
      ? courseItems
      : [{
          key: "no-courses",
          active: false,
          node: <div className={styles.noCoursesItem}>No courses yet</div>,
        }]),
  ];
  if (isLongCourseList) {
    coursesSectionItems.push({
      key: "all-courses",
      active: false,
      node: (
        <button
          type="button"
          onClick={() => setShowAllCourses((shown) => !shown)}
          className={`${styles.courseSubItem} ${styles.courseToggle}`}
          aria-expanded={showAllCourses}
        >
          {showAllCourses ? "Show fewer" : `Show all ${userCourses.length} courses`}
        </button>
      ),
    });
  }
  if (showArchivedLink) {
    coursesSectionItems.push({
      key: "archived-courses",
      active: isArchivedCourses,
      node: (
        <Link
          href="/courses/archived"
          onClick={closeMobile}
          className={`${styles.courseSubItem} ${styles.archivedCoursesLink} ${isArchivedCourses ? styles.courseSubItemActive : ""}`}
          aria-current={isArchivedCourses ? "page" : undefined}
        >
          <span className={styles.courseSubItemLabel}>Archived courses</span>
        </Link>
      ),
    });
  }

  const gradingItems: NavEntry[] = [];
  if (gradingRunsHref) {
    gradingItems.push(
      navLink("grading-runs", gradingRunsHref, "Grading runs", isGradingRuns && !activeAssignmentId, (
        <>
          <circle cx="12" cy="12" r="10" />
          <polygon points="10 8 16 12 10 16" />
        </>
      )),
    );
  }
  if (graderConfigsHref) {
    gradingItems.push(
      navLink("grader-configs", graderConfigsHref, "Grader configs", isGraderConfigs, (
        <>
          <line x1="4" y1="7" x2="20" y2="7" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <line x1="4" y1="17" x2="20" y2="17" />
          <line x1="15" y1="4" x2="15" y2="10" />
          <line x1="8" y1="9" x2="8" y2="15" />
          <line x1="17" y1="14" x2="17" y2="20" />
        </>
      )),
    );
  }
  if (playgroundHref) {
    gradingItems.push(
      navLink("playground", playgroundHref, "Playground", isPlayground, (
        <>
          <path d="M9 3h6" />
          <path d="M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3" />
          <line x1="7.5" y1="14" x2="16.5" y2="14" />
        </>
      )),
    );
  }

  const manageItems: NavEntry[] = [];
  if (usersHref) {
    manageItems.push(
      navLink("users", usersHref, "Users", isUsers, (
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
        </>
      )),
    );
  }
  if (jobsHref) {
    manageItems.push(
      navLink("jobs", jobsHref, "Jobs", isJobs, (
        <>
          <rect x="3" y="7" width="18" height="13" rx="2" />
          <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        </>
      )),
    );
  }
  if (emailHref) {
    manageItems.push(
      navLink("email", emailHref, "Email", isEmail, (
        <>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <polyline points="3 7 12 13 21 7" />
        </>
      )),
    );
  }
  if (logsHref) {
    manageItems.push(
      navLink("logs", logsHref, "Logs", isLogs, (
        <>
          <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
          <polyline points="14 3 14 9 20 9" />
          <line x1="8" y1="13" x2="16" y2="13" />
          <line x1="8" y1="17" x2="13" y2="17" />
        </>
      )),
    );
  }
  if (performanceHref) {
    manageItems.push(
      navLink("performance", performanceHref, "Performance", isPerformance, (
        <>
          <path d="M4 19a9 9 0 1 1 16 0" />
          <line x1="12" y1="15" x2="16" y2="10" />
        </>
      )),
    );
  }
  if (storageHref) {
    manageItems.push(
      navLink("storage", storageHref, "Storage", isStorage, (
        <>
          <ellipse cx="12" cy="5" rx="8" ry="3" />
          <path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" />
          <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
        </>
      )),
    );
  }

  if (transferHref) {
    manageItems.push(
      navLink("transfer", transferHref, "Import and export", isTransfer, (
        <>
          <polyline points="7 4 3 8 7 12" />
          <line x1="3" y1="8" x2="17" y2="8" />
          <polyline points="17 12 21 16 17 20" />
          <line x1="21" y1="16" x2="7" y2="16" />
        </>
      )),
    );
  }

  if (feedbackEnabled && user.roles.includes("platform_admin")) {
    manageItems.push(
      navLink("feedback", ADMIN_FEEDBACK_HREF, "Feedback", isAdminFeedback, (
        <>
          <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <line x1="8" y1="8" x2="16" y2="8" />
          <line x1="8" y1="12" x2="13" y2="12" />
        </>
      )),
    );
  }

  const sections: NavSectionData[] = [
    { id: "workspace", label: "Workspace", items: workspaceItems },
    ...(isAdminOnly
      ? []
      : [{
          id: "courses",
          label: "My courses",
          items: coursesSectionItems,
          nested: true,
        }]),
    { id: "grading", label: "Grading", items: gradingItems },
    { id: "manage", label: "Manage", items: manageItems },
  ];

  return (
    <div className={styles.shellWrapper}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <button
            type="button"
            className={styles.mobileMenuButton}
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle navigation menu"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>

          <Link href={dashboardHref} className={styles.logo}>
            <Wordmark />
          </Link>

          <nav aria-label="breadcrumb" className={styles.breadcrumb}>
            {isDashboard ? (
              <>
                <span className={styles.breadcrumbLink}>Workspace</span>
                <span className={styles.breadcrumbSeparator}>/</span>
                <span className={styles.breadcrumbCurrent}>Overview</span>
              </>
            ) : activeAssignmentId !== null ? (
              <>
                <span className={styles.breadcrumbLink}>My courses</span>
                <span className={styles.breadcrumbSeparator}>/</span>
                {effectiveCourseId ? (
                  <Link
                    href={`/${roleFromPath}/courses/${effectiveCourseId}`}
                    className={styles.breadcrumbLink}
                  >
                    {currentCourse?.title ?? currentAssignmentInfo?.courseTitle ?? "Course"}
                  </Link>
                ) : (
                  <span className={styles.breadcrumbLink}>Course</span>
                )}
                <span className={styles.breadcrumbSeparator}>/</span>
                {pathname.includes("/grader") ? (
                  <>
                    <Link
                      href={
                        effectiveCourseId
                          ? `/${roleFromPath}/courses/${effectiveCourseId}/assignments/${activeAssignmentId}`
                          : `/${roleFromPath}/assignments/${activeAssignmentId}`
                      }
                      className={styles.breadcrumbLink}
                    >
                      {currentAssignmentInfo?.title ?? "Assignment"}
                    </Link>
                    <span className={styles.breadcrumbSeparator}>/</span>
                    <span className={styles.breadcrumbCurrent}>Grader</span>
                  </>
                ) : pathname.includes("/progress-overview") || pathname.includes("/grade-overview") ? (
                  <>
                    <Link
                      href={
                        effectiveCourseId
                          ? `/${roleFromPath}/courses/${effectiveCourseId}/assignments/${activeAssignmentId}`
                          : `/${roleFromPath}/assignments/${activeAssignmentId}`
                      }
                      className={styles.breadcrumbLink}
                    >
                      {currentAssignmentInfo?.title ?? "Assignment"}
                    </Link>
                    <span className={styles.breadcrumbSeparator}>/</span>
                    <span className={styles.breadcrumbCurrent}>Progress overview</span>
                  </>
                ) : pathname.includes("/similarity") ? (
                  <>
                    <Link
                      href={
                        effectiveCourseId
                          ? `/${roleFromPath}/courses/${effectiveCourseId}/assignments/${activeAssignmentId}`
                          : `/${roleFromPath}/assignments/${activeAssignmentId}`
                      }
                      className={styles.breadcrumbLink}
                    >
                      {currentAssignmentInfo?.title ?? "Assignment"}
                    </Link>
                    <span className={styles.breadcrumbSeparator}>/</span>
                    <span className={styles.breadcrumbCurrent}>Similarity</span>
                  </>
                ) : pathname.includes("/grading") ? (
                  <>
                    <Link
                      href={
                        effectiveCourseId
                          ? `/${roleFromPath}/courses/${effectiveCourseId}/assignments/${activeAssignmentId}`
                          : `/${roleFromPath}/assignments/${activeAssignmentId}`
                      }
                      className={styles.breadcrumbLink}
                    >
                      {currentAssignmentInfo?.title ?? "Assignment"}
                    </Link>
                    <span className={styles.breadcrumbSeparator}>/</span>
                    <span className={styles.breadcrumbCurrent}>
                      {isGradingRuns ? "Grading runs" : "Grading"}
                    </span>
                  </>
                ) : (
                  <span className={styles.breadcrumbCurrent}>
                    {currentAssignmentInfo?.title ?? "Assignment"}
                  </span>
                )}
              </>
            ) : activeCourseId !== null ? (
              <>
                <span className={styles.breadcrumbLink}>My courses</span>
                <span className={styles.breadcrumbSeparator}>/</span>
                {pathname.includes("/students") ? (
                  pathname.includes("/grades") ? (
                    <>
                      <Link
                        href={`/${roleFromPath}/courses/${activeCourseId}`}
                        className={styles.breadcrumbLink}
                      >
                        {currentCourse?.title ?? "Course"}
                      </Link>
                      <span className={styles.breadcrumbSeparator}>/</span>
                      <Link
                        href={`/${roleFromPath}/courses/${activeCourseId}/students`}
                        className={styles.breadcrumbLink}
                      >
                        Students
                      </Link>
                      <span className={styles.breadcrumbSeparator}>/</span>
                      <span className={styles.breadcrumbCurrent}>Grade overview</span>
                    </>
                  ) : (
                    <>
                      <Link
                        href={`/${roleFromPath}/courses/${activeCourseId}`}
                        className={styles.breadcrumbLink}
                      >
                        {currentCourse?.title ?? "Course"}
                      </Link>
                      <span className={styles.breadcrumbSeparator}>/</span>
                      <span className={styles.breadcrumbCurrent}>Students</span>
                    </>
                  )
                ) : pathname.includes("/grader") ? (
                  <>
                    <Link
                      href={`/${currentCourse?.role ?? roleFromPath}/courses/${activeCourseId}`}
                      className={styles.breadcrumbLink}
                    >
                      {currentCourse?.title ?? "Course"}
                    </Link>
                    <span className={styles.breadcrumbSeparator}>/</span>
                    <span className={styles.breadcrumbCurrent}>Grader</span>
                  </>
                ) : (
                  <span className={styles.breadcrumbCurrent}>
                    {currentCourse?.title ?? "Course"}
                  </span>
                )}
              </>
            ) : (
              <>
                <Link href={dashboardHref} className={styles.breadcrumbLink}>
                  Overview
                </Link>
                <span className={styles.breadcrumbSeparator}>/</span>
                {isAssignmentsList ? (
                  <span className={styles.breadcrumbCurrent}>Assignments</span>
                ) : isStudentsList ? (
                  <span className={styles.breadcrumbCurrent}>Students</span>
                ) : pathname === "/teacher/grader" ? (
                  <span className={styles.breadcrumbCurrent}>Grader</span>
                ) : isArchivedCourses ? (
                  <span className={styles.breadcrumbCurrent}>Archived courses</span>
                ) : isEmail && emailHref ? (
                  <span className={styles.breadcrumbCurrent}>Email</span>
                ) : isTransfer && transferHref ? (
                  <span className={styles.breadcrumbCurrent}>Import and export</span>
                ) : pathname === "/settings" ? (
                  <span className={styles.breadcrumbCurrent}>Settings</span>
                ) : isSendFeedback ? (
                  <span className={styles.breadcrumbCurrent}>Send feedback</span>
                ) : isAdminFeedback ? (
                  <span className={styles.breadcrumbCurrent}>Feedback</span>
                ) : isLogs && logsHref ? (
                  requestLogIdMatch ? (
                    <>
                      <Link href={logsHref} className={styles.breadcrumbLink}>
                        Logs
                      </Link>
                      <span className={styles.breadcrumbSeparator}>/</span>
                      <span className={styles.breadcrumbCurrent}>Request #{requestLogIdMatch[1]}</span>
                    </>
                  ) : (
                    <span className={styles.breadcrumbCurrent}>Logs</span>
                  )
                ) : isPerformance && performanceHref ? (
                  <span className={styles.breadcrumbCurrent}>Performance</span>
                ) : isUsers && usersHref ? (
                  <span className={styles.breadcrumbCurrent}>Users</span>
                ) : isJobs && jobsHref ? (
                  pathname === jobsHref ? (
                    <span className={styles.breadcrumbCurrent}>Jobs</span>
                  ) : (
                    <>
                      <Link href={jobsHref} className={styles.breadcrumbLink}>
                        Jobs
                      </Link>
                      <span className={styles.breadcrumbSeparator}>/</span>
                      <span className={styles.breadcrumbCurrent}>Job</span>
                    </>
                  )
                ) : isStorage && storageHref ? (
                  pathname === storageHref ? (
                    <span className={styles.breadcrumbCurrent}>Storage</span>
                  ) : (
                    <>
                      <Link href={storageHref} className={styles.breadcrumbLink}>
                        Storage
                      </Link>
                      <span className={styles.breadcrumbSeparator}>/</span>
                      <span className={styles.breadcrumbCurrent}>
                        {pathname === "/teacher/storage/mine" ? "Mine" : "Person"}
                      </span>
                    </>
                  )
                ) : isPlayground && playgroundHref ? (
                  pathname === playgroundHref ? (
                    <span className={styles.breadcrumbCurrent}>Playground</span>
                  ) : (
                    <>
                      <Link href={playgroundHref} className={styles.breadcrumbLink}>
                        Playground
                      </Link>
                      <span className={styles.breadcrumbSeparator}>/</span>
                      <span className={styles.breadcrumbCurrent}>
                        {pathname === "/teacher/playground/agents"
                          ? "Coding agents"
                          : labRunMatch
                            ? `Run #${labRunMatch[1]}`
                            : "Lab"}
                      </span>
                    </>
                  )
                ) : isGraderConfigs && graderConfigsHref ? (
                  pathname === graderConfigsHref ? (
                    <span className={styles.breadcrumbCurrent}>Grader configs</span>
                  ) : (
                    <>
                      <Link href={graderConfigsHref} className={styles.breadcrumbLink}>
                        Grader configs
                      </Link>
                      <span className={styles.breadcrumbSeparator}>/</span>
                      <span className={styles.breadcrumbCurrent}>
                        {pathname.endsWith("/new") ? "New config" : "Config"}
                      </span>
                    </>
                  )
                ) : isGradingRuns && gradingRunsHref ? (
                  runIdMatch || submissionIdMatch ? (
                    <>
                      <Link href={gradingRunsHref} className={styles.breadcrumbLink}>
                        Grading runs
                      </Link>
                      <span className={styles.breadcrumbSeparator}>/</span>
                      <span className={styles.breadcrumbCurrent}>
                        {runIdMatch ? `Run #${runIdMatch[1]}` : `Submission #${submissionIdMatch?.[1]}`}
                      </span>
                    </>
                  ) : (
                    <span className={styles.breadcrumbCurrent}>Grading runs</span>
                  )
                ) : (
                  <span className={styles.breadcrumbCurrent}>
                    {pathname.split("/").filter(Boolean).pop() ?? ""}
                  </span>
                )}
              </>
            )}
          </nav>

          {isStaffAssignmentPage && (
            <Link href={`${pathname}/grading-runs`} className={styles.headerAction}>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <polyline points="3 3 3 8 8 8" />
                <polyline points="12 7 12 12 15 14" />
              </svg>
              Grading runs
            </Link>
          )}

          {showWorkspaceMeta && (
            <span className={styles.workspaceMeta}>
              {teachingTerm ? `${teachingTerm} · ` : ""}Teacher workspace
            </span>
          )}
        </div>
      </header>

      {/* Mobile Scrim */}
      {mobileOpen && (
        <div
          className={styles.scrim}
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`${styles.sidebar} ${mobileOpen ? styles.sidebarOpen : ""}`}
      >
        <div className={styles.sidebarBrand}>
          <Link href={dashboardHref}>
            <Wordmark />
          </Link>
        </div>
        <nav className={styles.navSection} aria-label="Sidebar Navigation">
          {sections
            .filter((section) => section.items.length > 0 || section.empty)
            .map((section) => {
              const isCollapsed = collapsed.has(section.id);
              // A collapsed section still shows the page you are on
              const visible = isCollapsed ? section.items.filter((item) => item.active) : section.items;
              const listId = `nav-section-${section.id}`;
              return (
                <div key={section.id} className={styles.navGroup}>
                  <button
                    type="button"
                    className={styles.navGroupToggle}
                    onClick={() => toggleSection(section.id)}
                    aria-expanded={!isCollapsed}
                    aria-controls={listId}
                  >
                    <span>{section.label}</span>
                    <svg
                      className={`${styles.navGroupChevron} ${isCollapsed ? styles.navGroupChevronCollapsed : ""}`}
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>
                  <div
                    id={listId}
                    className={`${styles.navGroupItems} ${section.nested ? styles.navGroupItemsNested : ""}`}
                  >
                    {visible.map((item) => (
                      <Fragment key={item.key}>{item.node}</Fragment>
                    ))}
                    {!isCollapsed && section.items.length === 0 && section.empty}
                  </div>
                </div>
              );
            })}
        </nav>

        {/* Sidebar Footer */}
        <div className={styles.sidebarFooter}>
          <div className={styles.themeToggleWrapper}>
            <ThemeToggle segmented />
          </div>
          <div className={styles.sidebarDivider} aria-hidden="true" />
          {userMenuOpen && (
            <>
              <div
                className={styles.userMenuBackdrop}
                onClick={() => setUserMenuOpen(false)}
                aria-hidden="true"
              />
              <div className={styles.userMenu}>
                <button
                  type="button"
                  className={styles.userMenuItem}
                  onClick={() => {
                    setUserMenuOpen(false);
                    closeMobile();
                    onEditProfile();
                  }}
                >
                  <ProfileIcon size={16} />
                  Change name
                </button>
                <Link
                  href="/settings"
                  className={styles.userMenuItem}
                  onClick={() => {
                    setUserMenuOpen(false);
                    closeMobile();
                  }}
                >
                  <SettingsIcon size={16} />
                  Settings
                </Link>
                <button type="button" className={styles.userMenuItem} onClick={onLogout}>
                  <LogOutIcon size={16} />
                  Log out
                </button>
                <p className={styles.appVersion}>v{appVersion}</p>
              </div>
            </>
          )}
          <button
            type="button"
            className={styles.sidebarUserButton}
            onClick={() => setUserMenuOpen(!userMenuOpen)}
            aria-expanded={userMenuOpen}
            aria-label={`Account menu for ${user.name}`}
          >
            <span className={styles.avatar} aria-hidden="true">
              {initials}
            </span>
            <span className={styles.userMeta}>
              <span className={styles.userName}>{user.name}</span>
              <span className={styles.userRole}>{accountLabel}</span>
            </span>
            <span className={styles.userChevron} aria-hidden="true">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="7 9 12 4 17 9" />
                <polyline points="7 15 12 20 17 15" />
              </svg>
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className={styles.mainContainer}>
        {banner}
        {children}
      </main>
    </div>
  );
}
