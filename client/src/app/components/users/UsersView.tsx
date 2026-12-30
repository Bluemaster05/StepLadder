"use client";

import { UserRowSkeletons } from "./UserSkeletons";
import { Skeleton, useRevealClass } from "@/app/components/skeleton";
import { useRef, type ReactNode } from "react";
import { AppLink } from "@/app/components/app-link";
import type { UserCounts, UserItem, UserRoleFilter } from "./types";
import { Pager, scrollToStart } from "@/app/components/pager";
import { RoleList, initialsFor } from "./RoleList";
import runStyles from "@/app/components/grading-runs/grading-runs.module.css";
import styles from "./users.module.css";
import { LoadError } from "@/app/components/load-error";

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
  error: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  onOpenCreate: () => void;
  /** The user's own page, where they're changed or deleted */
  userHref: (id: number) => string;
  createUserModal?: ReactNode;
}

const FILTERS: { filter: UserRoleFilter; label: string }[] = [
  { filter: "all", label: "All" },
  { filter: "STUDENT", label: "Students" },
  { filter: "TEACHER", label: "Teachers" },
  { filter: "PLATFORM_VIEWER", label: "Platform viewers" },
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
  error,
  onRetry,
  onOpenCreate,
  userHref,
  createUserModal,
}: UsersViewProps) {
  const reveal = useRevealClass(loading);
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
              {loading && !counts && <> <Skeleton width="3ch" /></>}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <UserRowSkeletons />
      ) : error ? (
        <LoadError message={error} onRetry={onRetry} />
      ) : users.length === 0 ? (
        <div className={runStyles.emptyState}>
          {searchQuery ? "No users match your search" : "No users with this role"}
        </div>
      ) : (
        <div className={`${styles.list} ${reveal}`}>
          {users.map((user) => (
            <AppLink key={user.id} href={userHref(user.id)} className={styles.userRow} isRow>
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
            </AppLink>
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
