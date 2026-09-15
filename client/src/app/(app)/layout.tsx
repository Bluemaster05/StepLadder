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
  const [userCourses, setUserCourses] = useState<{ id: number; title: string }[]>([]);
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
    role: "student role",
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
            coursesRes.data.map((c) => ({
              id: c.id,
              title: c.title,
            }))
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
    window.location.href = "/login";
  }

  // Breadcrumb segments & active course/assignment detection
  const isDashboard = pathname.startsWith("/dashboard");
  const courseMatch = pathname.match(/^\/courses\/(\d+)/);
  const activeCourseId = courseMatch ? Number(courseMatch[1]) : null;

  const assignmentMatch = pathname.match(/^\/assignments\/(\d+)/);
  const activeAssignmentId = assignmentMatch ? Number(assignmentMatch[1]) : null;

  useEffect(() => {
    if (!activeAssignmentId) {
      setCurrentAssignmentInfo(null);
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
            courseId: res.data.course?.id ?? (res.data as any).courseId ?? 0,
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

  const effectiveCourseId = activeCourseId ?? currentAssignmentInfo?.courseId ?? null;
  const currentCourse = effectiveCourseId
    ? userCourses.find((c) => c.id === effectiveCourseId)
    : null;

  useEffect(() => {
    if (effectiveCourseId) {
      setCoursesExpanded(true);
    }
  }, [effectiveCourseId]);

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

          <Link href="/dashboard" className={styles.logo}>
            LabSite
          </Link>

          {/* Breadcrumb Navigation per Section 5 */}
          <nav aria-label="breadcrumb" className={styles.breadcrumb}>
            {isDashboard ? (
              <span className={styles.breadcrumbCurrent}>Dashboard</span>
            ) : activeAssignmentId !== null ? (
              <>
                <Link href="/dashboard" className={styles.breadcrumbLink}>
                  Dashboard
                </Link>
                <span className={styles.breadcrumbSeparator}> &gt; </span>
                {currentAssignmentInfo?.courseId ? (
                  <Link
                    href={`/courses/${currentAssignmentInfo.courseId}`}
                    className={styles.breadcrumbLink}
                  >
                    {currentAssignmentInfo.courseTitle}
                  </Link>
                ) : (
                  <span className={styles.breadcrumbLink}>Course</span>
                )}
                <span className={styles.breadcrumbSeparator}> &gt; </span>
                <span className={styles.breadcrumbCurrent}>
                  {currentAssignmentInfo?.title ?? "Assignment"}
                </span>
              </>
            ) : activeCourseId !== null ? (
              <>
                <Link href="/dashboard" className={styles.breadcrumbLink}>
                  Dashboard
                </Link>
                <span className={styles.breadcrumbSeparator}> &gt; </span>
                {user.role === "teacher" ? (
                  <span className={styles.breadcrumbCurrent}>
                    {currentCourse?.title ?? "Course"}
                  </span>
                ) : (
                  <>
                    <Link
                      href={`/courses/${activeCourseId}`}
                      className={styles.breadcrumbLink}
                    >
                      {currentCourse?.title ?? "Course"}
                    </Link>
                    <span className={styles.breadcrumbSeparator}> &gt; </span>
                    <span className={styles.breadcrumbCurrent}>Assignments</span>
                  </>
                )}
              </>
            ) : (
              <>
                <Link href="/dashboard" className={styles.breadcrumbLink}>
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
            href="/dashboard"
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
                    return (
                      <Link
                        key={course.id}
                        href={`/courses/${course.id}`}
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
      <main className={styles.mainContainer}>{children}</main>
    </div>
  );
}
