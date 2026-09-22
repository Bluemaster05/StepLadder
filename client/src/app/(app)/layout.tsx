"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import ThemeToggle from "@/app/components/ThemeToggle";
import { getProfile, logout } from "@/lib/api/auth.api";
import { getCourses } from "@/lib/api/courses.api";
import { getAssignmentById } from "@/lib/api/assignments.api";
import styles from "./layout.module.css";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [coursesExpanded, setCoursesExpanded] = useState(false);
  const [userCourses, setUserCourses] = useState<{ id: number; title: string; role: "student" | "ta" | "teacher" }[]>([]);
  const [currentAssignmentInfo, setCurrentAssignmentInfo] = useState<{
    id: number;
    title: string;
    courseId: number;
    courseTitle: string;
  } | null>(null);
  const [user, setUser] = useState<{
    name: string;
    role: string;
  }>({
    name: "Student Name",
    role: "student",
  });

  useEffect(() => {
    async function loadUserAndCourses() {
      try {
        const res = await getProfile();
        if (res.success && res.data) {
          const email = res.data.email || "";
          const handle = email.split("@")[0] || "Student";
          const formattedName =
            handle.charAt(0).toUpperCase() + handle.slice(1);
          const roleText = res.data.role.toLowerCase();
          setUser({
            name: formattedName,
            role: roleText,
          });
        }
      } catch {
        // Fallback to initial display
      }

      try {
        const coursesRes = await getCourses();
        if (coursesRes.success && coursesRes.data && coursesRes.data.length > 0) {
          setUserCourses(
            coursesRes.data.map((c) => {
              const rawRole = (c.role ?? "STUDENT").toUpperCase();
              let roleType: "student" | "ta" | "teacher" = "student";
              if (rawRole === "TEACHER") roleType = "teacher";
              else if (rawRole === "TEACHING_ASSISTANT") roleType = "ta";
              return {
                id: c.id,
                title: c.title,
                role: roleType,
              };
            })
          );
        }
      } catch { }
    }
    loadUserAndCourses();
  }, []);

  async function handleLogout() {
    try {
      await logout();
    } catch { }
    window.location.href = "/";
  }

  // Active role detection from path or user profile
  const roleFromPath = pathname.startsWith("/teacher")
    ? "teacher"
    : pathname.startsWith("/ta")
    ? "ta"
    : pathname.startsWith("/student")
    ? "student"
    : user.role === "teacher"
    ? "teacher"
    : user.role === "ta"
    ? "ta"
    : "student";

  // Dashboard route: Teachers -> /teacher/dashboard; Students & TAs -> /student/dashboard
  const isTeacherUser =
    pathname.startsWith("/teacher") ||
    user.role === "teacher" ||
    user.role === "platform_admin";
  const dashboardHref = isTeacherUser ? "/teacher/dashboard" : "/student/dashboard";

  // Breadcrumb segments & active course/assignment detection
  const isDashboard =
    pathname === "/dashboard" ||
    pathname.endsWith("/dashboard");

  const courseMatch = pathname.match(/\/(?:teacher|student|ta)?\/?courses?\/(\d+)/);
  const activeCourseId = courseMatch ? Number(courseMatch[1]) : null;

  const assignmentMatch = pathname.match(/\/assignments\/(\d+)/);
  const activeAssignmentId = assignmentMatch ? Number(assignmentMatch[1]) : null;

  useEffect(() => {
    if (!activeAssignmentId) {
      return;
    }
    let isCancelled = false;
    async function loadAssignment() {
      try {
        const res = await getAssignmentById(activeAssignmentId!);
        if (!isCancelled && res.success && res.data) {
          setCurrentAssignmentInfo({
            id: res.data.id,
            title: res.data.title,
            courseId: res.data.course?.id ?? 0,
            courseTitle: res.data.course?.title ?? "Course",
          });
        }
      } catch {
        // Fallback
      }
    }
    loadAssignment();
    return () => {
      isCancelled = true;
    };
  }, [activeAssignmentId]);

  const effectiveCourseId = activeCourseId ?? (activeAssignmentId ? currentAssignmentInfo?.courseId ?? null : null);
  const currentCourse = effectiveCourseId
    ? userCourses.find((c) => c.id === effectiveCourseId)
    : null;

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
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>

          <Link href={dashboardHref} className={styles.logo}>
            LabSite
          </Link>

          {/* Breadcrumb Navigation per Section 5 */}
          <nav aria-label="breadcrumb" className={styles.breadcrumb}>
            {isDashboard ? (
              <span className={styles.breadcrumbCurrent}>Dashboard</span>
            ) : activeAssignmentId !== null ? (
              <>
                <Link href={dashboardHref} className={styles.breadcrumbLink}>
                  Dashboard
                </Link>
                <span className={styles.breadcrumbSeparator}> &gt; </span>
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
                <span className={styles.breadcrumbSeparator}> &gt; </span>
                {pathname.includes("/grading") ? (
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
                    <span className={styles.breadcrumbSeparator}> &gt; </span>
                    <span className={styles.breadcrumbCurrent}>Grading</span>
                  </>
                ) : (
                  <span className={styles.breadcrumbCurrent}>
                    {currentAssignmentInfo?.title ?? "Assignment"}
                  </span>
                )}
              </>
            ) : activeCourseId !== null ? (
              <>
                <Link href={dashboardHref} className={styles.breadcrumbLink}>
                  Dashboard
                </Link>
                <span className={styles.breadcrumbSeparator}> &gt; </span>
                {pathname.includes("/students") ? (
                  <>
                    <Link
                      href={`/${roleFromPath}/courses/${activeCourseId}`}
                      className={styles.breadcrumbLink}
                    >
                      {currentCourse?.title ?? "Course"}
                    </Link>
                    <span className={styles.breadcrumbSeparator}> &gt; </span>
                    <span className={styles.breadcrumbCurrent}>Students</span>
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
                  Dashboard
                </Link>
                <span className={styles.breadcrumbSeparator}> &gt; </span>
                <span className={styles.breadcrumbCurrent}>
                  {pathname.split("/").filter(Boolean).pop() ?? ""}
                </span>
              </>
            )}
          </nav>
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
        <nav className={styles.navSection} aria-label="Sidebar Navigation">
          <Link
            href={dashboardHref}
            onClick={() => setMobileOpen(false)}
            className={`${styles.navItem} ${isDashboard ? styles.navItemActive : ""
              }`}
          >
            Dashboard
          </Link>
          <div className={styles.coursesGroup}>
            <button
              type="button"
              onClick={() => setCoursesExpanded(!coursesExpanded)}
              className={`${styles.navItem} ${styles.navItemButton}`}
              aria-expanded={coursesExpanded}
            >
              <span>Courses</span>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`${styles.coursesArrow} ${
                  coursesExpanded ? styles.coursesArrowExpanded : ""
                }`}
                aria-hidden="true"
              >
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
            {coursesExpanded && (
              <div className={styles.coursesSubList}>
                {userCourses.length === 0 ? (
                  <div className={styles.noCoursesItem}>No courses yet</div>
                ) : (
                  userCourses.map((course) => {
                    const isActive = course.id === effectiveCourseId;
                    const courseRole = course.role || roleFromPath;
                    return (
                      <Link
                        key={course.id}
                        href={`/${courseRole}/courses/${course.id}`}
                        onClick={() => setMobileOpen(false)}
                        className={`${styles.courseSubItem} ${isActive ? styles.courseSubItemActive : ""
                          }`}
                      >
                        {course.title}
                      </Link>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </nav>

        {/* Sidebar Footer per Section 9 */}
        <div className={styles.sidebarFooter}>
          <div className={styles.themeToggleWrapper}>
            <ThemeToggle />
          </div>
          <div className={styles.sidebarDivider} aria-hidden="true" />
          <div className={styles.sidebarUser}>
            <div className={styles.sidebarUserInfo}>
              <div className={styles.avatar} aria-hidden="true" />
              <div className={styles.userMeta}>
                <p className={styles.userName}>{user.name}</p>
                <p className={styles.userRole}>[{user.role}]</p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Log out"
              onClick={handleLogout}
              className={styles.sidebarLogout}
              title="Log out"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className={styles.mainContainer}>
        {children}
      </main>
    </div>
  );
}
