"use client";

import { useRef, type ReactNode } from "react";
import Link from "next/link";
import type { UserCounts, UserItem, UserRoleFilter } from "./types";
import { Pager, scrollToStart } from "@/app/components/pager";
import { RoleList, initialsFor } from "./RoleList";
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
  const topRef = useRef<HTMLDivElement>(null);

  return (
    <div className={runStyles.container} ref={topRef}>
      <div className={runStyles.titleWrapper}>
        <div className={runStyles.titleRow}>
          <h1 className={runStyles.title}>Users</h1>
          <div className={runStyles.titleLine} aria-hidden="true" />
          <button
            type="button"
            className={`${runStyles.button} ${runStyles.buttonPrimary}`}
            onClick={onOpenCreate}
          >
            Create user
          </button>
        </div>
        <p className={runStyles.subtitle}>
          Every account on the platform. A teacher can also be a platform admin.
        </p>
      </div>

      <div className={styles.toolbar}>
        <input
          type="text"
          className={styles.search}
          placeholder="Search users"
          aria-label="Search users"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
        />
        <div className={styles.chips} role="group" aria-label="Filter by role">
          {FILTERS.map(({ filter, label }) => (
            <button
              key={filter}
              type="button"
              className={`${styles.chip} ${roleFilter === filter ? styles.chipActive : ""}`}
              aria-pressed={roleFilter === filter}
              onClick={() => onRoleFilterChange(filter)}
            >
              {label}
              {counts && ` (${counts[filter]})`}
            </button>
          ))}
        </div>
      </div>

      {message && (
        <p className={styles.message} role="alert">
          {message}
        </p>
      )}

      {loading ? (
        <div className={runStyles.loadingState}>Loading users...</div>
      ) : users.length === 0 ? (
        <div className={runStyles.emptyState}>
          {searchQuery ? "No users match your search" : "No users with this role"}
        </div>
      ) : (
        <div className={styles.list}>
          {users.map((user) => (
            <Link key={user.id} href={userHref(user.id)} className={styles.userRow}>
              <span className={styles.avatar} aria-hidden="true">
                {initialsFor(user.name)}
              </span>
              <span className={styles.userText}>
                <span className={styles.userName}>
                  {user.name}
                  {user.isCurrentUser && <span className={styles.youTag}>(you)</span>}
                </span>
                <span className={styles.userEmail}>{user.email}</span>
              </span>
              <RoleList roles={user.roles} />
            </Link>
          ))}
        </div>
      )}

      {/* Stays in place while the next page loads */}
      {counts && (
        <Pager
          page={page}
          totalPages={totalPages}
          pageSize={pageSize}
          total={counts[roleFilter]}
          onPageChange={(next) => {
            if (next > page) onNextPage();
            else onPreviousPage();
            scrollToStart(topRef.current);
          }}
          disabled={loading}
          label="User pages"
        />
      )}

      {createUserModal}
    </div>
  );
}
