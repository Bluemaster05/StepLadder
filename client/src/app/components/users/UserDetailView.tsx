"use client";

import { UserDetailSkeleton } from "./UserSkeletons";
import type { ReactNode } from "react";
import { AppLink } from "@/app/components/app-link";
import { LoadError } from "@/app/components/load-error";
import type { UserField, UserItem } from "./types";
import { RoleList, initialsFor } from "./RoleList";
import runStyles from "@/app/components/grading-runs/grading-runs.module.css";
import styles from "./users.module.css";

export interface UserDetailViewProps {
  /** Null while loading, or when the user doesn't exist */
  user: UserItem | null;
  loading: boolean;
  /** Why loading the user failed */
  error: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  /** The field being changed in place; its row shows `fieldEditor` instead of the value */
  editing: UserField | null;
  onEdit: (field: UserField) => void;
  fieldEditor?: ReactNode;
  onOpenDelete: () => void;
  deleteUserModal?: ReactNode;
  backHref: string;
}

const FIELD_LABELS: Record<UserField, string> = {
  role: "Role",
  name: "Name",
  email: "Email",
  password: "Password",
};

const FIELDS: UserField[] = ["role", "name", "email", "password"];

function EditIcon() {
  return (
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
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  );
}

/** One account, for platform admins: its role, name, email and password, each changed in place. */
export function UserDetailView({
  user,
  loading,
  error,
  onRetry,
  editing,
  onEdit,
  fieldEditor,
  onOpenDelete,
  deleteUserModal,
  backHref,
}: UserDetailViewProps) {
  const backLink = (
    <AppLink href={backHref} className={runStyles.backLink}>
      ← All users
    </AppLink>
  );

  if (!user) {
    return (
      <div className={runStyles.container}>
        {backLink}
        {loading ? (
          <UserDetailSkeleton fieldLabels={FIELDS.map((field) => FIELD_LABELS[field])} />
        ) : (
          <LoadError message={error ?? "This user could not be found."} onRetry={onRetry} />
        )}
      </div>
    );
  }

  const values: Record<UserField, ReactNode> = {
    role: <RoleList roles={user.roles} />,
    name: user.name,
    email: user.email,
    password: <span aria-label="Hidden">••••••••</span>,
  };

  return (
    <div className={runStyles.container}>
      {backLink}

      <div className={runStyles.titleWrapper}>
        <div className={runStyles.titleRow}>
          <span className={styles.avatar} aria-hidden="true">
            {initialsFor(user.name)}
          </span>
          <h1 className={runStyles.title}>
            {user.name}
            {user.isCurrentUser && <span className={styles.youTag}>(you)</span>}
          </h1>
          <div className={runStyles.titleLine} aria-hidden="true" />
        </div>
      </div>

      <div className={user.isCurrentUser ? undefined : runStyles.detailLayout}>
      <section className={runStyles.panel} aria-labelledby="account-title">
        <h2 id="account-title" className={runStyles.sectionTitle}>
          Account
        </h2>
        <dl className={styles.fieldList}>
          {FIELDS.map((field) => (
            <div key={field} className={styles.fieldRow}>
              <dt className={styles.fieldLabel}>{FIELD_LABELS[field]}</dt>
              <dd className={styles.fieldValue}>
                {editing === field ? fieldEditor : values[field]}
              </dd>
              {editing !== field && (
                <button
                  type="button"
                  className={styles.iconButton}
                  onClick={() => onEdit(field)}
                  aria-label={`Change ${FIELD_LABELS[field].toLowerCase()}`}
                  title={`Change ${FIELD_LABELS[field].toLowerCase()}`}
                >
                  <EditIcon />
                </button>
              )}
            </div>
          ))}
        </dl>
      </section>

      {!user.isCurrentUser && (
        <section
          className={`${runStyles.panel} ${styles.dangerZone}`}
          aria-labelledby="delete-title"
        >
          <h2 id="delete-title" className={runStyles.sectionTitle}>
            Delete user
          </h2>
          <p className={`${runStyles.notice} ${styles.dangerText}`}>
            Permanently delete this account. This cannot be undone.
          </p>
          <button
            type="button"
            className={`${runStyles.button} ${styles.buttonDanger}`}
            onClick={onOpenDelete}
          >
            Delete user...
          </button>
        </section>
      )}

      </div>

      {deleteUserModal}
    </div>
  );
}
