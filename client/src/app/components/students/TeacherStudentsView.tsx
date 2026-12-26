"use client";

import { RosterRowSkeletons } from "./RosterRowSkeletons";
import { LoadingText, useRevealClass } from "@/app/components/skeleton";
import { useMemo, useState, type ReactNode } from "react";
import { AppLink } from "@/app/components/app-link";
import { AssignmentHeader } from "@/app/components/assignment/AssignmentHeader";
import {
  memberToRosterPerson,
  plural,
  type PendingInviteItem,
  type RosterEnrollment,
  type RosterPerson,
  type StudentMemberItem,
  type StudentRoleFilter,
} from "./types";
import { Pager, usePagedList } from "@/app/components/pager";
import { RosterRow } from "./RosterRow";
import { PendingInviteModal, RosterPersonDialogs } from "./StudentDetailsModal";
import assignmentStyles from "@/app/components/assignment/AssignmentPage.module.css";
import panelStyles from "@/app/components/dashboard/DashboardPanels.module.css";
import styles from "./Roster.module.css";
import { LoadError } from "@/app/components/load-error";
import { TIPS, Tooltip } from "@/app/components/tooltip";

const ROSTER_PAGE_SIZE = 25;

export interface TeacherStudentsViewProps {
  rolePrefix?: "teacher" | "ta";
  courseId: number;
  courseTitle: string;
  sequenceSubtitle: string;
  archived?: boolean;
  students: StudentMemberItem[];
  loading: boolean;
  /** Why what the page is about couldn't be loaded */
  loadError: string | null;
  onRetry: () => void;
  onOpenAddStudents?: () => void;
  /** Downloads everyone's grades as a CSV file */
  onExportGrades?: () => void;
  isExporting?: boolean;
  onToggleTaRole?: (student: StudentMemberItem) => void;
  onRemoveStudent?: (student: StudentMemberItem) => Promise<boolean | void> | void;
  isRemoving?: boolean;
  removeError?: string | null;
  /** Emails invited before they had an account; shown under the members as pending */
  invites?: PendingInviteItem[];
  onCancelInvite?: (invite: PendingInviteItem) => void;
  addStudentsModal?: ReactNode;
}

/** One course's roster, laid out like the all-courses Students page; each card opens the person's details. */
export function TeacherStudentsView({
  rolePrefix = "teacher",
  courseId,
  courseTitle,
  sequenceSubtitle,
  archived = false,
  students,
  loading,
  loadError,
  onRetry,
  onOpenAddStudents,
  onExportGrades,
  isExporting = false,
  onToggleTaRole,
  onRemoveStudent,
  isRemoving = false,
  removeError = null,
  invites = [],
  onCancelInvite,
  addStudentsModal,
}: TeacherStudentsViewProps) {
  const reveal = useRevealClass(loading);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFilter, setRoleFilter] = useState<StudentRoleFilter>("all");
  const [selectedMembershipId, setSelectedMembershipId] = useState<number | null>(null);
  const [selectedInviteId, setSelectedInviteId] = useState<number | null>(null);

  // Back to All once the last invite is gone, since the Pending chip goes with it
  const roleFilter = selectedFilter === "pending" && invites.length === 0 ? "all" : selectedFilter;
  const isTeacher = rolePrefix === "teacher";
  const courseHref = `/${rolePrefix}/courses/${courseId}`;

  const people = useMemo(
    () =>
      students.map((student) =>
        memberToRosterPerson(student, { id: courseId, title: courseTitle, viewerRole: rolePrefix })
      ),
    [students, courseId, courseTitle, rolePrefix]
  );
  const studentByMembership = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);

  // Read from the latest list, so the dialog shows role changes and closes once they're removed
  const selectedPerson =
    people.find((person) => person.enrollments[0].membershipId === selectedMembershipId) ?? null;
  const selectedInvite = invites.find((invite) => invite.id === selectedInviteId) ?? null;

  const query = searchQuery.toLowerCase().trim();

  // Students first, then TAs, each by name
  const visiblePeople = useMemo(
    () =>
      people
        .filter((person) => {
          const role = person.enrollments[0].role;
          if (roleFilter === "pending") return false;
          if (roleFilter !== "all" && role !== roleFilter) return false;
          return !query || person.name.toLowerCase().includes(query) || person.email.toLowerCase().includes(query);
        })
        .sort((a, b) => {
          const ra = a.enrollments[0].role;
          const rb = b.enrollments[0].role;
          return ra === rb ? a.name.localeCompare(b.name) : ra === "student" ? -1 : 1;
        }),
    [people, roleFilter, query]
  );

  const visibleInvites = useMemo(() => {
    if (roleFilter !== "all" && roleFilter !== "pending") return [];
    return invites.filter((invite) => !query || invite.email.toLowerCase().includes(query));
  }, [invites, roleFilter, query]);

  // Members and then invites, paged as one list
  const entries = [
    ...visiblePeople.map((person) => ({ person, invite: null })),
    ...visibleInvites.map((invite) => ({ person: null, invite })),
  ];
  const { pageItems, pager, listRef } = usePagedList(entries, {
    pageSize: ROSTER_PAGE_SIZE,
    resetKey: `${roleFilter} ${query}`,
  });

  const studentCount = students.filter((s) => s.role === "student").length;
  const taCount = students.length - studentCount;

  const filters: { value: StudentRoleFilter; label: string; count: number }[] = [
    { value: "all", label: "All", count: students.length + invites.length },
    { value: "student", label: "Students", count: studentCount },
    { value: "ta", label: "TAs", count: taCount },
    ...(invites.length > 0 ? [{ value: "pending" as const, label: "Pending", count: invites.length }] : []),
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

  // The dialogs work on people and enrollments; the container works on members
  function memberFor(enrollment: RosterEnrollment): StudentMemberItem | undefined {
    return studentByMembership.get(enrollment.membershipId);
  }

  const handleToggleTaRole =
    isTeacher && onToggleTaRole
      ? (_person: RosterPerson, enrollment: RosterEnrollment) => {
          const member = memberFor(enrollment);
          if (member) onToggleTaRole(member);
        }
      : undefined;

  const handleRemoveMember =
    isTeacher && onRemoveStudent
      ? async (_person: RosterPerson, enrollment: RosterEnrollment) => {
          const member = memberFor(enrollment);
          return member ? onRemoveStudent(member) : false;
        }
      : undefined;

  return (
    <div className={assignmentStyles.page}>
      <div className={assignmentStyles.mainColumn}>
        <AssignmentHeader
          courseLabel={sequenceSubtitle}
          courseTitle={courseTitle}
          title="Roster"
          isLoading={loading}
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
            archived || (isTeacher && (onExportGrades || onOpenAddStudents)) ? (
              <>
                {archived && <span className={assignmentStyles.heroBadge}>Archived</span>}
                {isTeacher && onExportGrades && (
                  <Tooltip content={TIPS.exportGrades}>
                    {/* The tooltip can't be on the button: it shows nothing while disabled */}
                    <span>
                      <button
                        type="button"
                        className={`${assignmentStyles.secondaryButton} ${styles.exportButton}`}
                        onClick={onExportGrades}
                        disabled={isExporting || studentCount === 0}
                      >
                        {isExporting ? "Exporting…" : "Export grades"}
                      </button>
                    </span>
                  </Tooltip>
                )}
                {isTeacher && onOpenAddStudents && (
                  <button type="button" className={styles.heroButton} onClick={onOpenAddStudents}>
                    + Add students
                  </button>
                )}
              </>
            ) : undefined
          }
        />

        {archived && (
          <p className={assignmentStyles.archivedNotice} role="status">
            {isTeacher
              ? "This course is archived and read-only. Unarchive the course to change the roster."
              : "This course is archived and read-only."}
          </p>
        )}

        <section className={`${panelStyles.stats} ${styles.stats}`} aria-label="Summary">
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Students</span>
            </div>
            <p className={panelStyles.statValue}>
              <LoadingText loading={loading}>{studentCount}</LoadingText>
            </p>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Teaching assistants</span>
            </div>
            <p className={panelStyles.statValue}>
              <LoadingText loading={loading}>{taCount}</LoadingText>
            </p>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Members</span>
            </div>
            <p className={panelStyles.statValue}>
              <LoadingText loading={loading}>{students.length}</LoadingText>
            </p>
          </div>
          {isTeacher && (
            <div className={panelStyles.statCard}>
              <div className={panelStyles.statTop}>
                <span>Pending invites</span>
              </div>
              <p className={`${panelStyles.statValue} ${panelStyles.statValueAccent}`}>
                <LoadingText loading={loading}>{invites.length}</LoadingText>
              </p>
            </div>
          )}
        </section>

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
                <span className={styles.chipCount}><LoadingText loading={loading} width="2ch">{filter.count}</LoadingText></span>
              </button>
            ))}
          </div>
        </div>

        <div className={`${assignmentStyles.stepsList} ${reveal}`} ref={listRef}>
          {loading ? (
            <RosterRowSkeletons label="Loading roster…" />
          ) : loadError ? (
            <LoadError message={loadError} onRetry={onRetry} />
          ) : entries.length === 0 ? (
            <div className={assignmentStyles.notice}>{emptyMessage}</div>
          ) : (
            pageItems.map(({ person, invite }) => {
              if (person) {
                const enrollment = person.enrollments[0];
                const isTa = enrollment.role === "ta";
                return (
                  <RosterRow
                    key={enrollment.membershipId}
                    title={person.name}
                    subtitle={person.email}
                    variant={isTa ? "ta" : "student"}
                    label={`View details for ${person.name}`}
                    onOpen={() => setSelectedMembershipId(enrollment.membershipId)}
                    aside={
                      <span className={styles.rowRight}>
                        <span className={`${styles.role} ${isTa ? styles.roleTa : ""}`}>
                          {isTa ? "TA" : "Student"}
                        </span>
                      </span>
                    }
                  />
                );
              }
              return (
                <RosterRow
                  key={`invite-${invite.id}`}
                  title={invite.email}
                  subtitle="Joins when they sign up"
                  variant="pending"
                  label={`View pending invite for ${invite.email}`}
                  onOpen={() => setSelectedInviteId(invite.id)}
                  aside={
                    <span className={styles.rowRight}>
                      <span className={`${styles.role} ${styles.rolePending}`}>Pending</span>
                    </span>
                  }
                />
              );
            })
          )}
        </div>
        <Pager {...pager} label="Roster pages" />
      </div>

      <aside className={assignmentStyles.rail}>
        <section className={assignmentStyles.panel} aria-label="Course links">
          <div className={assignmentStyles.panelHead}>
            <h2 className={assignmentStyles.panelTitle}>Course</h2>
          </div>
          <div className={styles.linkList}>
            {isTeacher && onOpenAddStudents && (
              <button type="button" className={`${assignmentStyles.textButton} ${styles.railLink}`} onClick={onOpenAddStudents}>
                Add or invite students →
              </button>
            )}
            <AppLink href={courseHref} className={styles.railLink}>
              Back to course →
            </AppLink>
            <AppLink href={`/courses/${courseId}/grader`} className={styles.railLink}>
              Open grader →
            </AppLink>
            {isTeacher && (
              <AppLink href="/teacher/students" className={styles.railLink}>
                Students in all courses →
              </AppLink>
            )}
          </div>
        </section>
      </aside>

      <RosterPersonDialogs
        person={selectedPerson}
        onClose={() => setSelectedMembershipId(null)}
        onToggleTaRole={handleToggleTaRole}
        onRemoveMember={handleRemoveMember}
        isRemoving={isRemoving}
        removeError={removeError}
      />

      <PendingInviteModal
        invite={selectedInvite}
        courseTitle={courseTitle}
        onClose={() => setSelectedInviteId(null)}
        onCancelInvite={
          isTeacher && onCancelInvite
            ? (invite) => {
                setSelectedInviteId(null);
                onCancelInvite(invite);
              }
            : undefined
        }
      />

      {addStudentsModal}
    </div>
  );
}
