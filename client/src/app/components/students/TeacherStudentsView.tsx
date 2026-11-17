"use client";

import { useEffect, useState, useMemo, type ReactNode } from "react";
import Link from "next/link";
import { AssignmentHeader } from "@/app/components/assignment/AssignmentHeader";
import {
  plural,
  rosterInitials,
  type PendingInviteItem,
  type StudentMemberItem,
  type StudentRoleFilter,
} from "./types";
import { ConfirmRemoveStudentModal } from "./ConfirmRemoveStudentModal";
import assignmentStyles from "@/app/components/assignment/AssignmentPage.module.css";
import styles from "./Roster.module.css";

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

const MENU_WIDTH = 230;
/** Room the tallest menu needs (header and three items); with less below its button, it opens above. */
const MENU_HEIGHT = 200;

/** Fixed to the window: either `top` (opens down) or `bottom` (opens up) is set. */
interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
}

/** Where the options menu opens: under its button, or above it when there's no room below. */
function menuPositionFor(button: HTMLElement): MenuPosition {
  const rect = button.getBoundingClientRect();
  const left = Math.max(Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 16), 16);
  return rect.bottom + 6 + MENU_HEIGHT <= window.innerHeight
    ? { top: rect.bottom + 6, left }
    : { bottom: window.innerHeight - rect.top + 6, left };
}

function DotsIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="5" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="12" cy="19" r="2" />
    </svg>
  );
}

function MenuIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** One course's roster: students, TAs and pending invites. */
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
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFilter, setRoleFilter] = useState<StudentRoleFilter>("all");
  // Back to All once the last invite is gone, since the Pending chip goes with it
  const roleFilter =
    selectedFilter === "pending" && invites.length === 0 ? "all" : selectedFilter;

  // Options menu state
  const [activeMenuStudentId, setActiveMenuStudentId] = useState<number | null>(null);
  const [activeMenuInviteId, setActiveMenuInviteId] = useState<number | null>(null);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);

  // Confirm remove student modal state
  const [studentPendingRemove, setStudentPendingRemove] = useState<StudentMemberItem | null>(null);

  const isTeacher = rolePrefix === "teacher";
  const canManageMembers = isTeacher && Boolean(onToggleTaRole || onRemoveStudent);
  const courseHref = `/${rolePrefix}/courses/${courseId}`;
  const gradesHref = (student: StudentMemberItem) =>
    `${courseHref}/students/${student.userId || student.id}/grades`;

  function closeMenu() {
    setActiveMenuStudentId(null);
    setActiveMenuInviteId(null);
    setMenuPosition(null);
  }

  // Close the menu on any outside click, scroll or resize (it is fixed to the window)
  useEffect(() => {
    window.addEventListener("click", closeMenu);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    return () => {
      window.removeEventListener("click", closeMenu);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, []);

  const handleOpenRemoveConfirm = (student: StudentMemberItem) => {
    closeMenu();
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

  // Close the menu, then hand the role edit (Student <-> TA) to the container
  function handleToggleTaRole(student: StudentMemberItem) {
    closeMenu();
    onToggleTaRole?.(student);
  }

  function handleCancelInvite(invite: PendingInviteItem) {
    closeMenu();
    onCancelInvite?.(invite);
  }

  const query = searchQuery.toLowerCase().trim();

  // Students first, then TAs, each by name
  const filteredStudents = useMemo(() => {
    return students
      .filter((s) => {
        if (roleFilter === "pending") return false;
        if (roleFilter !== "all" && s.role !== roleFilter) return false;
        return !query || s.name.toLowerCase().includes(query) || s.email.toLowerCase().includes(query);
      })
      .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === "student" ? -1 : 1));
  }, [students, roleFilter, query]);

  const filteredInvites = useMemo(() => {
    if (roleFilter !== "all" && roleFilter !== "pending") return [];
    return invites.filter((i) => !query || i.email.toLowerCase().includes(query));
  }, [invites, roleFilter, query]);

  const studentCount = students.filter((s) => s.role === "student").length;
  const taCount = students.length - studentCount;
  const total = students.length + invites.length;

  const activeStudent = students.find((s) => s.id === activeMenuStudentId) ?? null;
  const activeInvite = invites.find((i) => i.id === activeMenuInviteId) ?? null;

  const filters: { value: StudentRoleFilter; label: string; count: number }[] = [
    { value: "all", label: "All", count: total },
    { value: "student", label: "Students", count: studentCount },
    { value: "ta", label: "TAs", count: taCount },
    ...(invites.length > 0
      ? [{ value: "pending" as const, label: "Pending", count: invites.length }]
      : []),
  ];

  const emptyMessage = searchQuery
    ? "No one matches your search."
    : roleFilter === "pending"
      ? "No pending invites."
      : roleFilter === "ta"
        ? "No TAs in this course yet."
        : roleFilter === "student"
          ? "No students in this course yet."
          : isTeacher && onOpenAddStudents
            ? "No one is enrolled yet. Use Add students to enroll or invite them."
            : "No one is enrolled in this course yet.";

  const share = (count: number) => (total > 0 ? `${(count / total) * 100}%` : "0%");

  return (
    <div className={assignmentStyles.page}>
      <div className={assignmentStyles.mainColumn}>
        <AssignmentHeader
          courseLabel={sequenceSubtitle}
          courseTitle={courseTitle}
          title="Roster"
          meta={
            loading
              ? undefined
              : [
                  plural(studentCount, "student"),
                  plural(taCount, "TA"),
                  invites.length > 0 ? plural(invites.length, "pending invite") : "",
                ]
                  .filter(Boolean)
                  .join(" · ")
          }
          actions={
            isTeacher && onOpenAddStudents ? (
              <button type="button" className={styles.heroButton} onClick={onOpenAddStudents}>
                + Add students
              </button>
            ) : undefined
          }
        />

        <div className={styles.toolbar}>
          <input
            type="search"
            className={styles.control}
            placeholder="Search by name or email"
            aria-label="Search the roster"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <div className={styles.chips} role="group" aria-label="Filter by role">
            {filters.map((filter) => (
              <button
                key={filter.value}
                type="button"
                className={`${styles.chip} ${roleFilter === filter.value ? styles.chipActive : ""}`}
                aria-pressed={roleFilter === filter.value}
                onClick={() => setRoleFilter(filter.value)}
              >
                {filter.label}
                <span className={styles.chipCount}>{filter.count}</span>
              </button>
            ))}
          </div>
        </div>

        {errorMessage && (
          <div className={styles.error} role="alert">
            {errorMessage}
          </div>
        )}

        <div className={assignmentStyles.stepsList}>
          {loading ? (
            <div className={assignmentStyles.notice}>Loading roster…</div>
          ) : filteredStudents.length === 0 && filteredInvites.length === 0 ? (
            <div className={assignmentStyles.notice}>{emptyMessage}</div>
          ) : (
            <>
              {filteredStudents.map((student) => {
                const isTa = student.role === "ta";
                const menuOpen = activeMenuStudentId === student.id;
                const identity = (
                  <>
                    <span className={styles.rowTitle}>{student.name}</span>
                    <span className={styles.rowMeta}>{student.email}</span>
                  </>
                );
                return (
                  <div
                    key={student.id}
                    className={`${assignmentStyles.stepCard} ${styles.row} ${!isTa ? styles.rowLinked : ""}`}
                  >
                    <span className={`${styles.avatar} ${isTa ? styles.avatarTa : ""}`} aria-hidden="true">
                      {rosterInitials(student.name || student.email)}
                    </span>
                    {isTa ? (
                      <div className={styles.rowMain}>{identity}</div>
                    ) : (
                      <Link
                        href={gradesHref(student)}
                        className={styles.rowMain}
                        title={`View ${student.name}'s grade overview`}
                      >
                        {identity}
                      </Link>
                    )}
                    <div className={styles.rowRight}>
                      {!isTa && (
                        <Link href={gradesHref(student)} className={styles.rowLink}>
                          Grades →
                        </Link>
                      )}
                      <span className={`${styles.role} ${isTa ? styles.roleTa : ""}`}>
                        {isTa ? "TA" : "Student"}
                      </span>
                      {canManageMembers && (
                        <button
                          type="button"
                          className={`${styles.menuButton} ${menuOpen ? styles.menuButtonOpen : ""}`}
                          aria-label={`Options for ${student.name}`}
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (menuOpen) {
                              closeMenu();
                            } else {
                              setActiveMenuInviteId(null);
                              setActiveMenuStudentId(student.id);
                              setMenuPosition(menuPositionFor(e.currentTarget));
                            }
                          }}
                        >
                          <DotsIcon />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {filteredInvites.map((invite) => {
                const menuOpen = activeMenuInviteId === invite.id;
                return (
                  <div
                    key={`invite-${invite.id}`}
                    className={`${assignmentStyles.stepCard} ${styles.row} ${styles.rowPending}`}
                  >
                    <span className={`${styles.avatar} ${styles.avatarPending}`} aria-hidden="true">
                      {rosterInitials(invite.email)}
                    </span>
                    <div className={styles.rowMain}>
                      <span className={styles.rowTitle}>{invite.email}</span>
                      <span className={styles.rowMeta}>Joins when they sign up</span>
                    </div>
                    <div className={styles.rowRight}>
                      <span className={`${styles.role} ${styles.rolePending}`}>Pending</span>
                      {isTeacher && onCancelInvite && (
                        <button
                          type="button"
                          className={`${styles.menuButton} ${menuOpen ? styles.menuButtonOpen : ""}`}
                          aria-label={`Options for ${invite.email}`}
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (menuOpen) {
                              closeMenu();
                            } else {
                              setActiveMenuStudentId(null);
                              setActiveMenuInviteId(invite.id);
                              setMenuPosition(menuPositionFor(e.currentTarget));
                            }
                          }}
                        >
                          <DotsIcon />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>

      <aside className={assignmentStyles.rail}>
        <section className={assignmentStyles.panel} aria-label="Roster summary">
          <div className={assignmentStyles.panelHead}>
            <h2 className={assignmentStyles.panelTitle}>Summary</h2>
          </div>
          <div className={styles.mixBar} aria-hidden="true">
            <span className={styles.mixStudents} style={{ width: share(studentCount) }} />
            <span className={styles.mixTas} style={{ width: share(taCount) }} />
          </div>
          <p className={styles.summaryRow}>
            <span className={styles.summaryLabel}>
              <span className={styles.dot} aria-hidden="true" />
              Students
            </span>
            <span className={styles.summaryValue}>{loading ? "…" : studentCount}</span>
          </p>
          <p className={styles.summaryRow}>
            <span className={styles.summaryLabel}>
              <span className={`${styles.dot} ${styles.dotTa}`} aria-hidden="true" />
              Teaching assistants
            </span>
            <span className={styles.summaryValue}>{loading ? "…" : taCount}</span>
          </p>
          {isTeacher && (
            <p className={styles.summaryRow}>
              <span className={styles.summaryLabel}>
                <span className={`${styles.dot} ${styles.dotPending}`} aria-hidden="true" />
                Pending invites
              </span>
              <span className={styles.summaryValue}>{loading ? "…" : invites.length}</span>
            </p>
          )}
          {isTeacher && onOpenAddStudents && (
            <button type="button" className={assignmentStyles.panelLink} onClick={onOpenAddStudents}>
              Add or invite students →
            </button>
          )}
        </section>

        <section className={assignmentStyles.panel} aria-label="Course links">
          <div className={assignmentStyles.panelHead}>
            <h2 className={assignmentStyles.panelTitle}>Course</h2>
          </div>
          <div className={styles.linkList}>
            <Link href={courseHref} className={styles.railLink}>
              Back to course →
            </Link>
            <Link href={`/courses/${courseId}/grader`} className={styles.railLink}>
              Open grader →
            </Link>
            {isTeacher && (
              <Link href="/teacher/students" className={styles.railLink}>
                Students in all courses →
              </Link>
            )}
          </div>
        </section>
      </aside>

      {/* Options menu for a member */}
      {activeStudent && menuPosition && (
        <div
          className={styles.menu}
          role="menu"
          style={menuPosition}
          onClick={(e) => e.stopPropagation()}
        >
          <div className={styles.menuHeader}>
            <div className={styles.menuLabel}>
              {activeStudent.role === "ta" ? "Teaching assistant" : "Student"}
            </div>
            <div className={styles.menuEmail}>{activeStudent.email}</div>
          </div>
          {activeStudent.role === "student" && (
            <Link href={gradesHref(activeStudent)} className={styles.menuItem} role="menuitem">
              <MenuIcon>
                <path d="M3 3v18h18" />
                <polyline points="7 14 11 10 15 13 20 8" />
              </MenuIcon>
              <span>View grades</span>
            </Link>
          )}
          {onToggleTaRole && (
            <button
              type="button"
              role="menuitem"
              className={styles.menuItem}
              onClick={() => handleToggleTaRole(activeStudent)}
            >
              <MenuIcon>
                <polyline points="16 3 21 3 21 8" />
                <line x1="4" y1="20" x2="21" y2="3" />
                <polyline points="21 16 21 21 16 21" />
                <line x1="15" y1="15" x2="21" y2="21" />
                <line x1="4" y1="4" x2="9" y2="9" />
              </MenuIcon>
              <span>{activeStudent.role === "ta" ? "Make student" : "Give TA role"}</span>
            </button>
          )}
          {onRemoveStudent && (
            <button
              type="button"
              role="menuitem"
              className={`${styles.menuItem} ${styles.menuItemDanger}`}
              onClick={() => handleOpenRemoveConfirm(activeStudent)}
            >
              <MenuIcon>
                <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="8.5" cy="7" r="4" />
                <line x1="18" y1="8" x2="23" y2="13" />
                <line x1="23" y1="8" x2="18" y2="13" />
              </MenuIcon>
              <span>Remove from course</span>
            </button>
          )}
        </div>
      )}

      {/* Options menu for a pending invite */}
      {activeInvite && menuPosition && (
        <div
          className={styles.menu}
          role="menu"
          style={menuPosition}
          onClick={(e) => e.stopPropagation()}
        >
          <div className={styles.menuHeader}>
            <div className={styles.menuLabel}>Pending invite</div>
            <div className={styles.menuEmail}>{activeInvite.email}</div>
          </div>
          <button
            type="button"
            role="menuitem"
            className={`${styles.menuItem} ${styles.menuItemDanger}`}
            onClick={() => handleCancelInvite(activeInvite)}
          >
            <MenuIcon>
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </MenuIcon>
            <span>Cancel invite</span>
          </button>
        </div>
      )}

      <ConfirmRemoveStudentModal
        isOpen={studentPendingRemove !== null}
        studentName={studentPendingRemove?.name}
        studentEmail={studentPendingRemove?.email}
        isRemoving={isRemoving}
        error={removeError}
        onConfirm={handleConfirmRemove}
        onClose={handleCloseRemoveConfirm}
      />

      {addStudentsModal}
    </div>
  );
}
