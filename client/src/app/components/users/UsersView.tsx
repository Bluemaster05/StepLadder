"use client";

import { useRef, type ReactNode } from "react";
import Link from "next/link";
import type { UserCounts, UserItem, UserRoleFilter } from "./types";
import { RoleList } from "./RoleList";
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
  /** Why loading failed */
  message: string | null;
  onOpenCreate: () => void;
  /** The user's own page, where they're changed or deleted */
  userHref: (id: number) => string;
  createUserModal?: ReactNode;
}

const FILTERS: { filter: UserRoleFilter; label: string }[] = [
  { filter: "all", label: "All" },
  { filter: "STUDENT", label: "Students" },
  { filter: "TEACHER", label: "Teachers" },
  { filter: "PLATFORM_ADMIN", label: "Platform admins" },
];

/** Every account on the platform, for platform admins: find one, or create one. */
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
  onOpenCreate,
  userHref,
  createUserModal,
}: UsersViewProps) {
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

      {loading ? (
        <div className={studentStyles.loadingMessage}>Loading users...</div>
      ) : users.length === 0 ? (
        <div className={studentStyles.noStudentsMessage}>
          {searchQuery ? "No users match your search." : "No users with this role."}
        </div>
      ) : (
        <div className={studentStyles.studentsList}>
          {users.map((user) => (
            <Link
              key={user.id}
              href={userHref(user.id)}
              className={`${studentStyles.studentCard} ${studentStyles.studentCardClickable}`}
            >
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
              </div>
            </Link>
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

      {createUserModal}
    </div>
  );
}
