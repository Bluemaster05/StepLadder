"use client";

import { useEffect, useState, useMemo, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  PendingInviteItem,
  StudentMemberItem,
  StudentRoleFilter,
} from "./types";
import { AddStudentLink } from "./AddStudentLink";
import { ConfirmRemoveStudentModal } from "./ConfirmRemoveStudentModal";
import styles from "@/app/(app)/teacher/courses/[courseId]/students/students.module.css";

export interface TeacherStudentsViewProps {
  rolePrefix?: "teacher" | "ta";
  courseId: number;
  courseTitle: string;
  sequenceSubtitle: string;
  students: StudentMemberItem[];
  loading: boolean;
  onOpenAddStudents?: () => void;
  onToggleTaRole?: (student: StudentMemberItem) => void;
  onRemoveStudent?: (student: StudentMemberItem) => Promise<boolean | void> | void;
  isRemoving?: boolean;
  removeError?: string | null;
  /** Emails invited before they had an account; shown under the members as pending */
  invites?: PendingInviteItem[];
  onCancelInvite?: (invite: PendingInviteItem) => void;
  /** Shown above the list, e.g. when cancelling an invite fails */
  errorMessage?: string | null;
  addStudentsModal?: ReactNode;
}

/** Where the 3-dot menu opens: under its button, kept inside the window. */
function menuPositionFor(button: HTMLElement) {
  const rect = button.getBoundingClientRect();
  const leftPos = Math.min(rect.right - 220, window.innerWidth - 240);
  return { top: rect.bottom + 6, left: Math.max(leftPos, 16) };
}

export function TeacherStudentsView({
  rolePrefix = "teacher",
  courseId,
  courseTitle,
  sequenceSubtitle,
  students,
  loading,
  onOpenAddStudents,
  onToggleTaRole,
  onRemoveStudent,
  isRemoving = false,
  removeError = null,
  invites = [],
  onCancelInvite,
  errorMessage,
  addStudentsModal,
}: TeacherStudentsViewProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFilter, setRoleFilter] = useState<StudentRoleFilter>("all");
  // Back to All once the last invite is gone, since the Pending tab goes with it
  const roleFilter =
    selectedFilter === "pending" && invites.length === 0 ? "all" : selectedFilter;

  // 3-Dot popover state
  const [activeMenuStudentId, setActiveMenuStudentId] = useState<number | null>(null);
  const [activeMenuInviteId, setActiveMenuInviteId] = useState<number | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);

  // Confirm remove student modal state
  const [studentPendingRemove, setStudentPendingRemove] = useState<StudentMemberItem | null>(null);

  const handleOpenRemoveConfirm = (student: StudentMemberItem) => {
    setActiveMenuStudentId(null);
    setMenuPosition(null);
    setStudentPendingRemove(student);
  };

  const handleCloseRemoveConfirm = () => {
    if (!isRemoving) {
      setStudentPendingRemove(null);
    }
  };

  const handleConfirmRemove = async () => {
    if (!studentPendingRemove || !onRemoveStudent) return;
    const result = await onRemoveStudent(studentPendingRemove);
    if (result !== false) {
      setStudentPendingRemove(null);
    }
  };

  // Close 3-dot menu when clicking outside
  useEffect(() => {
    function handleWindowClick() {
      setActiveMenuStudentId(null);
      setActiveMenuInviteId(null);
      setMenuPosition(null);
    }
    window.addEventListener("click", handleWindowClick);
    return () => window.removeEventListener("click", handleWindowClick);
  }, []);

  // Close the menu, then hand the role edit (Student <-> TA) to the container
  function handleToggleTaRole(student: StudentMemberItem) {
    setActiveMenuStudentId(null);
    setMenuPosition(null);
    onToggleTaRole?.(student);
  }

  function handleCancelInvite(invite: PendingInviteItem) {
    setActiveMenuInviteId(null);
    setMenuPosition(null);
    onCancelInvite?.(invite);
  }

  // Filtered students list based on search and role filter
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (roleFilter === "pending") {
        return false;
      }
      if (roleFilter !== "all" && s.role !== roleFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (
          s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [students, roleFilter, searchQuery]);

  const filteredInvites = useMemo(() => {
    if (roleFilter !== "all" && roleFilter !== "pending") {
      return [];
    }
    const q = searchQuery.toLowerCase().trim();
    return invites.filter((i) => !q || i.email.includes(q));
  }, [invites, roleFilter, searchQuery]);

  const studentCount = useMemo(
    () => students.filter((s) => s.role === "student").length,
    [students]
  );
  const taCount = useMemo(
    () => students.filter((s) => s.role === "ta").length,
    [students]
  );

  const activeStudent = useMemo(
    () => students.find((s) => s.id === activeMenuStudentId) || null,
    [students, activeMenuStudentId]
  );
  const activeInvite = useMemo(
    () => invites.find((i) => i.id === activeMenuInviteId) || null,
    [invites, activeMenuInviteId]
  );

  return (
    <div className={styles.container}>
      {/* Back Link to Course */}
      <Link
        href={`/${rolePrefix}/courses/${courseId}`}
        className={styles.backLink}
        aria-label="Back to course dashboard"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="19" y1="12" x2="5" y2="12" />
          <polyline points="12 19 5 12 12 5" />
        </svg>
        <span>Back to course</span>
      </Link>

      {/* Header with Title and Horizontal Accent Line */}
      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Students</h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        <p className={styles.courseSubtitle}>
          {courseTitle && sequenceSubtitle
            ? `${courseTitle} — ${sequenceSubtitle}`
            : courseTitle || sequenceSubtitle}
        </p>
      </div>

      {/* Toolbar: Search and Add Students */}
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <div className={styles.searchContainer}>
            <div className={styles.searchIcon} aria-hidden="true">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </div>
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Search enrolled students..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {rolePrefix === "teacher" && onOpenAddStudents && (
          <div className={styles.toolbarRight}>
            <AddStudentLink onAddStudent={onOpenAddStudents} />
          </div>
        )}
      </div>

      {/* Filter Tabs */}
      <div className={styles.filterTabs}>
        <button
          type="button"
          className={`${styles.tabButton} ${
            roleFilter === "all" ? styles.tabButtonActive : ""
          }`}
          onClick={() => setRoleFilter("all")}
        >
          All
          <span className={styles.tabCount}>
            ({students.length + invites.length})
          </span>
        </button>
        <button
          type="button"
          className={`${styles.tabButton} ${
            roleFilter === "student" ? styles.tabButtonActive : ""
          }`}
          onClick={() => setRoleFilter("student")}
        >
          Students
          <span className={styles.tabCount}>({studentCount})</span>
        </button>
        <button
          type="button"
          className={`${styles.tabButton} ${
            roleFilter === "ta" ? styles.tabButtonActive : ""
          }`}
          onClick={() => setRoleFilter("ta")}
        >
          TAs
          <span className={styles.tabCount}>({taCount})</span>
        </button>
        {invites.length > 0 && (
          <button
            type="button"
            className={`${styles.tabButton} ${
              roleFilter === "pending" ? styles.tabButtonActive : ""
            }`}
            onClick={() => setRoleFilter("pending")}
          >
            Pending
            <span className={styles.tabCount}>({invites.length})</span>
          </button>
        )}
      </div>

      {errorMessage && (
        <div className={styles.errorMessage} role="alert">
          {errorMessage}
        </div>
      )}

      {/* Students List Container */}
      {loading ? (
        <div className={styles.loadingMessage}>Loading students...</div>
      ) : filteredStudents.length === 0 && filteredInvites.length === 0 ? (
        <div className={styles.noStudentsMessage}>
          {searchQuery
            ? "No students match your search."
            : roleFilter === "pending"
            ? "No pending invites."
            : roleFilter !== "all"
            ? `No members with ${roleFilter.toUpperCase()} role.`
            : "No students enrolled in this course yet. Click 'Add students' to enroll."}
        </div>
      ) : (
        <div className={styles.studentsList}>
          {filteredStudents.map((student) => {
            const isTa = student.role === "ta";
            const targetStudentId = student.userId || student.id;
            const gradesHref = `/${rolePrefix}/courses/${courseId}/students/${targetStudentId}/grades`;

            return (
              <div
                key={student.id}
                className={`${styles.studentCard} ${!isTa ? styles.studentCardClickable : ""}`}
                onClick={
                  !isTa
                    ? (e) => {
                        // Do not trigger card navigation if clicking the 3-dot options menu
                        const target = e.target as HTMLElement | null;
                        if (
                          target?.closest(`.${styles.menuButton}`) ||
                          target?.closest(`.${styles.menuDropdown}`)
                        ) {
                          return;
                        }
                        router.push(gradesHref);
                      }
                    : undefined
                }
              >
                <div className={styles.studentCardLeft}>
                  <div className={styles.studentInfo}>
                    {!isTa ? (
                      <Link
                        href={gradesHref}
                        className={styles.studentNameLink}
                        title={`View ${student.name}'s grade overview`}
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                      >
                        {student.name}
                      </Link>
                    ) : (
                      <span className={styles.studentName}>{student.name}</span>
                    )}
                    <span className={styles.studentEmail}>{student.email}</span>
                  </div>
                </div>

                <div className={styles.studentCardRight}>
                  <div className={styles.studentRoleRow}>
                    <span
                      className={`${styles.roleDot} ${
                        student.role === "ta"
                          ? styles.roleDotTa
                          : styles.roleDotStudent
                      }`}
                      aria-hidden="true"
                    />
                    <span>[{student.role}]</span>
                  </div>

                  {/* 3-Dot Options Button (only for teachers) */}
                  {rolePrefix === "teacher" && (onToggleTaRole || onRemoveStudent) && (
                    <button
                      type="button"
                      className={styles.menuButton}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (activeMenuStudentId === student.id) {
                          setActiveMenuStudentId(null);
                          setMenuPosition(null);
                        } else {
                          setActiveMenuInviteId(null);
                          setActiveMenuStudentId(student.id);
                          setMenuPosition(menuPositionFor(e.currentTarget));
                        }
                      }}
                      aria-label={`Options for ${student.name}`}
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <circle cx="12" cy="5" r="2" />
                        <circle cx="12" cy="12" r="2" />
                        <circle cx="12" cy="19" r="2" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {filteredInvites.map((invite) => (
            <div key={`invite-${invite.id}`} className={styles.studentCard}>
              <div className={styles.studentCardLeft}>
                <div className={styles.studentInfo}>
                  <span className={styles.studentName}>{invite.email}</span>
                  <span className={styles.studentEmail}>
                    Joins when they sign up
                  </span>
                </div>
              </div>

              <div className={styles.studentCardRight}>
                <div className={styles.studentRoleRow}>
                  <span
                    className={`${styles.roleDot} ${styles.roleDotPending}`}
                    aria-hidden="true"
                  />
                  <span>[pending]</span>
                </div>

                {rolePrefix === "teacher" && onCancelInvite && (
                  <button
                    type="button"
                    className={styles.menuButton}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (activeMenuInviteId === invite.id) {
                        setActiveMenuInviteId(null);
                        setMenuPosition(null);
                      } else {
                        setActiveMenuStudentId(null);
                        setActiveMenuInviteId(invite.id);
                        setMenuPosition(menuPositionFor(e.currentTarget));
                      }
                    }}
                    aria-label={`Options for ${invite.email}`}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <circle cx="12" cy="5" r="2" />
                      <circle cx="12" cy="12" r="2" />
                      <circle cx="12" cy="19" r="2" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 3-Dot Popover Menu */}
      {activeStudent && menuPosition && (
        <div
          className={styles.menuDropdown}
          style={{
            top: `${menuPosition.top}px`,
            left: `${menuPosition.left}px`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className={styles.menuHeader}>
            <div className={styles.menuHeaderLabel}>Student Info</div>
            <div className={styles.menuHeaderEmail}>{activeStudent.email}</div>
            <div className={styles.menuHeaderRole}>
              <span
                className={`${styles.roleDot} ${
                  activeStudent.role === "ta"
                    ? styles.roleDotTa
                    : styles.roleDotStudent
                }`}
                aria-hidden="true"
              />
              <span>
                {activeStudent.role === "ta"
                  ? "Teaching Assistant"
                  : "Student"}
              </span>
            </div>
          </div>

          <button
            type="button"
            className={styles.menuItem}
            onClick={() => handleToggleTaRole(activeStudent)}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={styles.menuItemIcon}
            >
              <polyline points="16 3 21 3 21 8" />
              <line x1="4" y1="20" x2="21" y2="3" />
              <polyline points="21 16 21 21 16 21" />
              <line x1="15" y1="15" x2="21" y2="21" />
              <line x1="4" y1="4" x2="9" y2="9" />
            </svg>
            <span>
              {activeStudent.role === "ta" ? "Make student" : "Give TA role"}
            </span>
          </button>
          {onRemoveStudent && (
            <button
              type="button"
              className={`${styles.menuItem} ${styles.menuItemDanger}`}
              onClick={() => handleOpenRemoveConfirm(activeStudent)}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={styles.menuItemIcon}
              >
                <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="8.5" cy="7" r="4" />
                <line x1="18" y1="8" x2="23" y2="13" />
                <line x1="23" y1="8" x2="18" y2="13" />
              </svg>
              <span>Remove from course</span>
            </button>
          )}
        </div>
      )}

      {activeInvite && menuPosition && (
        <div
          className={styles.menuDropdown}
          style={{
            top: `${menuPosition.top}px`,
            left: `${menuPosition.left}px`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className={styles.menuHeader}>
            <div className={styles.menuHeaderLabel}>Pending Invite</div>
            <div className={styles.menuHeaderEmail}>{activeInvite.email}</div>
          </div>

          <button
            type="button"
            className={styles.menuItem}
            onClick={() => handleCancelInvite(activeInvite)}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={styles.menuItemIcon}
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
            <span>Cancel invite</span>
          </button>
        </div>
      )}

      {/* Confirm Remove Student Modal */}
      <ConfirmRemoveStudentModal
        isOpen={studentPendingRemove !== null}
        studentName={studentPendingRemove?.name}
        studentEmail={studentPendingRemove?.email}
        isRemoving={isRemoving}
        error={removeError}
        onConfirm={handleConfirmRemove}
        onClose={handleCloseRemoveConfirm}
      />

      {/* Add Students Modal */}
      {addStudentsModal}
    </div>
  );
}
