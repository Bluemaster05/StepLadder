"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  enrollmentHref,
  formatAccountRoles,
  formatRosterDate,
  rosterInitials,
  type PendingInviteItem,
  type RosterEnrollment,
  type RosterPerson,
} from "./types";
import { ConfirmRemoveStudentModal } from "./ConfirmRemoveStudentModal";
import rosterStyles from "./Roster.module.css";
import styles from "./StudentDetailsModal.module.css";

function CloseIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

interface DialogShellProps {
  labelId: string;
  /** False while another dialog sits on top, so Escape and backdrop clicks go to that one */
  active: boolean;
  onClose: () => void;
  children: ReactNode;
}

function DialogShell({ labelId, active, onClose, children }: DialogShellProps) {
  useEffect(() => {
    if (!active) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [active, onClose]);

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelId}
      onClick={(e) => {
        if (active && e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.dialog}>{children}</div>
    </div>
  );
}

export interface StudentDetailsPanelProps {
  person: RosterPerson;
  /** Student <-> TA in one course; offered for courses you teach */
  onToggleTaRole?: (person: RosterPerson, enrollment: RosterEnrollment) => void;
  /** Starts removing them from one course (the container confirms first) */
  onRemove?: (person: RosterPerson, enrollment: RosterEnrollment) => void;
  /** Membership with a change in flight; its buttons are disabled */
  busyMembershipId?: number | null;
  /** Shown above the courses, e.g. when a role change fails */
  error?: string | null;
}

/** A person's account facts and every course of yours they're in; used in the dialog and inline on rows. */
export function StudentDetailsPanel({
  person,
  onToggleTaRole,
  onRemove,
  busyMembershipId = null,
  error = null,
}: StudentDetailsPanelProps) {
  const studentIn = person.enrollments.filter((e) => e.role === "student").length;

  return (
    <>
      <section aria-label="Account">
        <p className={styles.sectionLabel}>Account</p>
        <div className={styles.facts}>
          <div className={styles.fact}>
            <p className={styles.factLabel}>Account type</p>
            <p className={styles.factValue}>{formatAccountRoles(person.accountRoles)}</p>
          </div>
          <div className={styles.fact}>
            <p className={styles.factLabel}>Member since</p>
            <p className={styles.factValue}>{formatRosterDate(person.accountCreatedAt)}</p>
          </div>
          <div className={styles.fact}>
            <p className={styles.factLabel}>Your courses</p>
            <p className={styles.factValue}>
              {person.enrollments.length}
              {studentIn !== person.enrollments.length && ` · ${studentIn} as student`}
            </p>
          </div>
        </div>
      </section>

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <section aria-label="Courses">
        <p className={styles.sectionLabel}>
          {person.enrollments.length === 1 ? "Course" : "Courses"}
        </p>
        <div className={styles.courses}>
          {person.enrollments.map((enrollment) => {
            const isTa = enrollment.role === "ta";
            const canManage = enrollment.viewerRole === "teacher";
            const busy = busyMembershipId === enrollment.membershipId;
            return (
              <div key={enrollment.membershipId} className={styles.course}>
                <div className={styles.courseTop}>
                  <span className={styles.courseTitle}>{enrollment.courseTitle}</span>
                  <span className={`${rosterStyles.role} ${isTa ? rosterStyles.roleTa : ""}`}>
                    {isTa ? "TA" : "Student"}
                  </span>
                </div>
                <p className={styles.courseMeta}>Joined {formatRosterDate(enrollment.joinedAt)}</p>
                <div className={styles.courseActions}>
                  {isTa ? (
                    <Link href={enrollmentHref(person.userId, enrollment)} className={styles.button}>
                      Course roster →
                    </Link>
                  ) : (
                    <Link
                      href={enrollmentHref(person.userId, enrollment)}
                      className={`${styles.button} ${styles.buttonPrimary}`}
                    >
                      Grade overview →
                    </Link>
                  )}
                  {canManage && onToggleTaRole && (
                    <button
                      type="button"
                      className={styles.button}
                      disabled={busy}
                      onClick={() => onToggleTaRole(person, enrollment)}
                    >
                      {busy ? "Saving…" : isTa ? "Make student" : "Give TA role"}
                    </button>
                  )}
                  {canManage && onRemove && (
                    <button
                      type="button"
                      className={`${styles.button} ${styles.buttonDanger}`}
                      disabled={busy}
                      onClick={() => onRemove(person, enrollment)}
                    >
                      Remove from course
                    </button>
                  )}
                  {!canManage && <span className={styles.note}>Only the course teacher can change roles.</span>}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

export interface StudentDetailsModalProps {
  /** The person to show; null keeps the dialog closed */
  person: RosterPerson | null;
  onClose: () => void;
  /** Student <-> TA in one course; offered for courses you teach */
  onToggleTaRole?: (person: RosterPerson, enrollment: RosterEnrollment) => void;
  /** Starts removing them from one course (the container confirms first) */
  onRemove?: (person: RosterPerson, enrollment: RosterEnrollment) => void;
  /** Membership with a change in flight; its buttons are disabled */
  busyMembershipId?: number | null;
  /** Shown above the courses, e.g. when a role change fails */
  error?: string | null;
  /** False while the remove confirmation is open on top */
  active?: boolean;
}

/** A person on a roster: their account, every course of yours they're in, and what you can change. */
export function StudentDetailsModal({
  person,
  onClose,
  onToggleTaRole,
  onRemove,
  busyMembershipId = null,
  error = null,
  active = true,
}: StudentDetailsModalProps) {
  if (!person) return null;

  const onlyTa = person.enrollments.length > 0 && person.enrollments.every((e) => e.role === "ta");

  return (
    <DialogShell labelId="student-details-title" active={active} onClose={onClose}>
      <div className={styles.header}>
        <span className={`${styles.avatar} ${onlyTa ? styles.avatarTa : ""}`} aria-hidden="true">
          {rosterInitials(person.name || person.email)}
        </span>
        <div className={styles.identity}>
          <h2 id="student-details-title" className={styles.name}>
            {person.name}
          </h2>
          <p className={styles.email}>{person.email}</p>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
      </div>

      <StudentDetailsPanel
        person={person}
        onToggleTaRole={onToggleTaRole}
        onRemove={onRemove}
        busyMembershipId={busyMembershipId}
        error={error}
      />
    </DialogShell>
  );
}

export interface PendingInviteModalProps {
  /** The invite to show; null keeps the dialog closed */
  invite: PendingInviteItem | null;
  courseTitle: string;
  onClose: () => void;
  onCancelInvite?: (invite: PendingInviteItem) => void;
}

/** An email invited to the course that hasn't signed up yet. */
export function PendingInviteModal({ invite, courseTitle, onClose, onCancelInvite }: PendingInviteModalProps) {
  if (!invite) return null;

  return (
    <DialogShell labelId="pending-invite-title" active onClose={onClose}>
      <div className={styles.header}>
        <span className={`${styles.avatar} ${styles.avatarPending}`} aria-hidden="true">
          {rosterInitials(invite.email)}
        </span>
        <div className={styles.identity}>
          <h2 id="pending-invite-title" className={styles.name}>
            {invite.email}
          </h2>
          <p className={styles.email}>Invited to {courseTitle || "this course"}</p>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
      </div>

      <div className={styles.course}>
        <div className={styles.courseTop}>
          <span className={styles.courseTitle}>No account yet</span>
          <span className={`${rosterStyles.role} ${rosterStyles.rolePending}`}>Pending</span>
        </div>
        <p className={styles.courseMeta}>They join the course when they sign up with this email.</p>
        {onCancelInvite && (
          <div className={styles.courseActions}>
            <button
              type="button"
              className={`${styles.button} ${styles.buttonDanger}`}
              onClick={() => onCancelInvite(invite)}
            >
              Cancel invite
            </button>
          </div>
        )}
      </div>
    </DialogShell>
  );
}

export interface ConfirmRoleChangeModalProps {
  /** The change to confirm; null keeps the dialog closed */
  change: { person: RosterPerson; enrollment: RosterEnrollment } | null;
  onConfirm: () => void;
  onClose: () => void;
}

/** "Give Ada the TA role in Web Services?" before a role changes. */
export function ConfirmRoleChangeModal({ change, onConfirm, onClose }: ConfirmRoleChangeModalProps) {
  if (!change) return null;
  const { person, enrollment } = change;
  const makingTa = enrollment.role === "student";

  return (
    <DialogShell labelId="confirm-role-title" active onClose={onClose}>
      <div className={styles.header}>
        <div className={styles.identity}>
          <h2 id="confirm-role-title" className={styles.name}>
            {makingTa ? "Give TA role?" : "Make student?"}
          </h2>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
      </div>
      <p className={styles.confirmText}>
        {makingTa ? (
          <>
            <strong>{person.name}</strong> will become a teaching assistant in{" "}
            <strong>{enrollment.courseTitle}</strong> and be able to grade and check off work there.
          </>
        ) : (
          <>
            <strong>{person.name}</strong> will go back to being a student in{" "}
            <strong>{enrollment.courseTitle}</strong> and will no longer be able to grade there.
          </>
        )}
      </p>
      <div className={styles.confirmActions}>
        <button type="button" className={styles.button} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={onConfirm} autoFocus>
          {makingTa ? "Give TA role" : "Make student"}
        </button>
      </div>
    </DialogShell>
  );
}

export interface RosterPersonDialogsProps {
  /** The person whose details are open; null when none */
  person: RosterPerson | null;
  onClose: () => void;
  onToggleTaRole?: (person: RosterPerson, enrollment: RosterEnrollment) => void;
  /** Removes them from one course; resolves false when it failed (the confirmation stays open) */
  onRemoveMember?: (person: RosterPerson, enrollment: RosterEnrollment) => Promise<boolean | void> | void;
  isRemoving?: boolean;
  removeError?: string | null;
  busyMembershipId?: number | null;
  actionError?: string | null;
}

export interface RosterConfirmationsOptions {
  onToggleTaRole?: (person: RosterPerson, enrollment: RosterEnrollment) => void;
  /** Removes them from one course; resolves false when it failed (the confirmation stays open) */
  onRemoveMember?: (person: RosterPerson, enrollment: RosterEnrollment) => Promise<boolean | void> | void;
  isRemoving?: boolean;
  removeError?: string | null;
}

/**
 * The "Give TA role?" and "Remove student" confirmations. Returns callbacks for the details
 * panel (undefined when the action isn't offered), whether one is open, and the dialogs to render.
 */
export function useRosterConfirmations({
  onToggleTaRole,
  onRemoveMember,
  isRemoving = false,
  removeError = null,
}: RosterConfirmationsOptions) {
  const [pendingRemove, setPendingRemove] = useState<{
    person: RosterPerson;
    enrollment: RosterEnrollment;
  } | null>(null);
  const [pendingRole, setPendingRole] = useState<{
    person: RosterPerson;
    enrollment: RosterEnrollment;
  } | null>(null);

  function handleConfirmRole() {
    if (!pendingRole || !onToggleTaRole) return;
    onToggleTaRole(pendingRole.person, pendingRole.enrollment);
    setPendingRole(null);
  }

  async function handleConfirmRemove() {
    if (!pendingRemove || !onRemoveMember) return;
    const result = await onRemoveMember(pendingRemove.person, pendingRemove.enrollment);
    if (result !== false) setPendingRemove(null);
  }

  const requestRoleChange = onToggleTaRole
    ? (person: RosterPerson, enrollment: RosterEnrollment) => setPendingRole({ person, enrollment })
    : undefined;
  const requestRemove = onRemoveMember
    ? (person: RosterPerson, enrollment: RosterEnrollment) => setPendingRemove({ person, enrollment })
    : undefined;

  const dialogs = (
    <>
      <ConfirmRoleChangeModal
        change={pendingRole}
        onConfirm={handleConfirmRole}
        onClose={() => setPendingRole(null)}
      />
      <ConfirmRemoveStudentModal
        isOpen={pendingRemove !== null}
        studentName={pendingRemove?.person.name}
        studentEmail={pendingRemove?.person.email}
        courseTitle={pendingRemove?.enrollment.courseTitle}
        isRemoving={isRemoving}
        error={removeError}
        onConfirm={handleConfirmRemove}
        onClose={() => {
          if (!isRemoving) setPendingRemove(null);
        }}
      />
    </>
  );

  return {
    requestRoleChange,
    requestRemove,
    isOpen: pendingRemove !== null || pendingRole !== null,
    dialogs,
  };
}

/** The details dialog, plus the confirmations it opens on top of itself. */
export function RosterPersonDialogs({
  person,
  onClose,
  onToggleTaRole,
  onRemoveMember,
  isRemoving = false,
  removeError = null,
  busyMembershipId = null,
  actionError = null,
}: RosterPersonDialogsProps) {
  const confirmations = useRosterConfirmations({ onToggleTaRole, onRemoveMember, isRemoving, removeError });

  return (
    <>
      <StudentDetailsModal
        person={person}
        onClose={onClose}
        onToggleTaRole={confirmations.requestRoleChange}
        onRemove={confirmations.requestRemove}
        busyMembershipId={busyMembershipId}
        error={actionError}
        active={!confirmations.isOpen}
      />
      {confirmations.dialogs}
    </>
  );
}
