"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ACCOUNT_TYPES,
  accountTypeLabel,
  type AccountType,
  type EditUserMode,
  type Role,
  type UserCounts,
  type UserItem,
  type UserRoleFilter,
} from "./types";
import studentStyles from "@/app/(app)/teacher/courses/[courseId]/students/students.module.css";
import runStyles from "@/app/components/grading-runs/grading-runs.module.css";
import styles from "./users.module.css";

export interface UsersViewProps {
  /** The current page of users for the search and tab */
  users: UserItem[];
  /** Matches across all pages; null until the first load */
  counts: UserCounts | null;
  loading: boolean;
  /** 1-based */
  page: number;
  totalPages: number;
  pageSize: number;
  onPreviousPage: () => void;
  onNextPage: () => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  roleFilter: UserRoleFilter;
  onRoleFilterChange: (filter: UserRoleFilter) => void;
  /** Why loading, or the last change, failed */
  message: string | null;
  /** What the last change did, when it isn't visible in the list (a new password) */
  notice: string | null;
  /** The user a change is being saved for; their menu is disabled meanwhile */
  busyUserId: number | null;
  onOpenCreate: () => void;
  onSetAccountType: (user: UserItem, type: AccountType) => void;
  onDeleteUser: (user: UserItem) => void;
  onEditUser: (user: UserItem, mode: EditUserMode) => void;
  createUserModal?: ReactNode;
  editUserModal?: ReactNode;
}

const ROLE_DOT: Record<Role, string> = {
  STUDENT: studentStyles.roleDotStudent,
  TEACHER: styles.roleDotTeacher,
  PLATFORM_ADMIN: styles.roleDotAdmin,
};

const ROLE_NAME: Record<Role, string> = {
  STUDENT: "student",
  TEACHER: "teacher",
  PLATFORM_ADMIN: "platform admin",
};

const FILTERS: { filter: UserRoleFilter; label: string }[] = [
  { filter: "all", label: "All" },
  { filter: "STUDENT", label: "Students" },
  { filter: "TEACHER", label: "Teachers" },
  { filter: "PLATFORM_ADMIN", label: "Platform admins" },
];

function RoleList({ roles }: { roles: Role[] }) {
  return (
    <span className={styles.roleList}>
      {roles.map((role) => (
        <span key={role} className={studentStyles.studentRoleRow}>
          <span className={`${studentStyles.roleDot} ${ROLE_DOT[role]}`} aria-hidden="true" />
          <span>[{ROLE_NAME[role]}]</span>
        </span>
      ))}
    </span>
  );
}

/** Every account on the platform, for platform admins: create, change account type, delete. */
export function UsersView({
  users,
  counts,
  loading,
  page,
  totalPages,
  pageSize,
  onPreviousPage,
  onNextPage,
  searchQuery,
  onSearchChange,
  roleFilter,
  onRoleFilterChange,
  message,
  notice,
  busyUserId,
  onOpenCreate,
  onSetAccountType,
  onDeleteUser,
  onEditUser,
  createUserModal,
  editUserModal,
}: UsersViewProps) {
  // 3-dot popover state; deleting asks once more inside the menu
  const [activeMenuUserId, setActiveMenuUserId] = useState<number | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  function closeMenu() {
    setActiveMenuUserId(null);
    setMenuPosition(null);
    setConfirmingDelete(false);
  }

  useEffect(() => {
    window.addEventListener("click", closeMenu);
    return () => window.removeEventListener("click", closeMenu);
  }, []);

  const activeUser = users.find((u) => u.id === activeMenuUserId) ?? null;

  // Changing page from the pager at the bottom starts the reader at the top of the list
  const topRef = useRef<HTMLDivElement>(null);
  function goToPage(change: () => void) {
    change();
    topRef.current?.scrollIntoView({ block: "start" });
  }

  return (
    <div className={`${studentStyles.container} ${styles.scrollTarget}`} ref={topRef}>
      <div className={studentStyles.titleWrapper}>
        <div className={studentStyles.titleRow}>
          <h1 className={studentStyles.title}>Users</h1>
          <div className={studentStyles.titleLine} aria-hidden="true" />
        </div>
        <p className={studentStyles.courseSubtitle}>
          Every account on the platform. A teacher can also be a platform admin.
        </p>
      </div>

      <div className={studentStyles.toolbar}>
        <div className={studentStyles.toolbarLeft}>
          <div className={studentStyles.searchContainer}>
            <div className={studentStyles.searchIcon} aria-hidden="true">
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
              className={studentStyles.searchInput}
              placeholder="Search users by name or email..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </div>
        </div>
        <div className={studentStyles.toolbarRight}>
          <button type="button" className={studentStyles.addStudentsButton} onClick={onOpenCreate}>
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
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Create user</span>
          </button>
        </div>
      </div>

      <div className={studentStyles.filterTabs}>
        {FILTERS.map(({ filter, label }) => (
          <button
            key={filter}
            type="button"
            className={`${studentStyles.tabButton} ${
              roleFilter === filter ? studentStyles.tabButtonActive : ""
            }`}
            onClick={() => onRoleFilterChange(filter)}
          >
            {label}
            {counts && <span className={studentStyles.tabCount}>({counts[filter]})</span>}
          </button>
        ))}
      </div>

      {message && (
        <p className={styles.message} role="alert">
          {message}
        </p>
      )}
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}

      {loading ? (
        <div className={studentStyles.loadingMessage}>Loading users...</div>
      ) : users.length === 0 ? (
        <div className={studentStyles.noStudentsMessage}>
          {searchQuery ? "No users match your search." : "No users with this role."}
        </div>
      ) : (
        <div className={studentStyles.studentsList}>
          {users.map((user) => (
            <div key={user.id} className={studentStyles.studentCard}>
              <div className={studentStyles.studentCardLeft}>
                <div className={studentStyles.studentInfo}>
                  <span className={studentStyles.studentName}>
                    {user.name}
                    {user.isCurrentUser && <span className={styles.youTag}>(you)</span>}
                  </span>
                  <span className={studentStyles.studentEmail}>{user.email}</span>
                </div>
              </div>

              <div className={studentStyles.studentCardRight}>
                <RoleList roles={user.roles} />
                <button
                  type="button"
                  className={studentStyles.menuButton}
                  disabled={busyUserId === user.id}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (activeMenuUserId === user.id) {
                      closeMenu();
                    } else {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const leftPos = Math.min(rect.right - 240, window.innerWidth - 260);
                      setConfirmingDelete(false);
                      setActiveMenuUserId(user.id);
                      setMenuPosition({ top: rect.bottom + 6, left: Math.max(leftPos, 16) });
                    }
                  }}
                  aria-label={`Options for ${user.name}`}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="12" cy="5" r="2" />
                    <circle cx="12" cy="12" r="2" />
                    <circle cx="12" cy="19" r="2" />
                  </svg>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Stays in place while the next page loads */}
      {counts && counts[roleFilter] > 0 && (
        <nav className={styles.pager} aria-label="User pages">
          <button
            type="button"
            className={runStyles.button}
            onClick={() => goToPage(onPreviousPage)}
            disabled={loading || page <= 1}
          >
            Previous
          </button>
          <span className={styles.pagerStatus}>
            Page {page} of {totalPages} · {(page - 1) * pageSize + 1}–
            {Math.min(page * pageSize, counts[roleFilter])} of {counts[roleFilter]}
          </span>
          <button
            type="button"
            className={runStyles.button}
            onClick={() => goToPage(onNextPage)}
            disabled={loading || page >= totalPages}
          >
            Next
          </button>
        </nav>
      )}

      {activeUser && menuPosition && (
        <div
          className={studentStyles.menuDropdown}
          style={{ top: `${menuPosition.top}px`, left: `${menuPosition.left}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className={studentStyles.menuHeader}>
            <div className={studentStyles.menuHeaderLabel}>Account</div>
            <div className={studentStyles.menuHeaderEmail}>{activeUser.email}</div>
            <div className={studentStyles.menuHeaderRole}>
              <span>{accountTypeLabel(activeUser.accountType)}</span>
            </div>
          </div>

          <div className={styles.menuSectionLabel}>Change to</div>
          {ACCOUNT_TYPES.map(({ type, label, roles }) => {
            if (type === activeUser.accountType) {
              return (
                <div key={type} className={styles.menuItemCurrent}>
                  {label} (current)
                </div>
              );
            }
            // An admin can't take away their own admin role
            if (activeUser.isCurrentUser && !roles.includes("PLATFORM_ADMIN")) return null;
            return (
              <button
                key={type}
                type="button"
                className={studentStyles.menuItem}
                onClick={() => {
                  closeMenu();
                  onSetAccountType(activeUser, type);
                }}
              >
                {label}
              </button>
            );
          })}

          <div className={styles.menuSectionLabel}>Profile</div>
          <button
            type="button"
            className={studentStyles.menuItem}
            onClick={() => {
              closeMenu();
              onEditUser(activeUser, "name");
            }}
          >
            Change name
          </button>

          <div className={styles.menuSectionLabel}>Sign-in</div>
          {(["email", "password"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className={studentStyles.menuItem}
              onClick={() => {
                closeMenu();
                onEditUser(activeUser, mode);
              }}
            >
              {mode === "email" ? "Change email" : "Change password"}
            </button>
          ))}

          {!activeUser.isCurrentUser && (
            <button
              type="button"
              className={`${studentStyles.menuItem} ${styles.menuItemDanger}`}
              onClick={() => {
                if (!confirmingDelete) {
                  setConfirmingDelete(true);
                  return;
                }
                closeMenu();
                onDeleteUser(activeUser);
              }}
            >
              {confirmingDelete ? "Click again to delete permanently" : "Delete user"}
            </button>
          )}
        </div>
      )}

      {createUserModal}
      {editUserModal}
    </div>
  );
}
