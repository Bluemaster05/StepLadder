import type { Dispatch, SetStateAction } from "react";
import type {
  CourseInviteResponseDto,
  CourseInviteResultDto,
  CourseResponseDto,
  MembershipResponseDto,
} from "@/lib/api/courses.api";
import { formatUserName } from "@/lib/userName";

export type StudentMemberRole = "student" | "ta";

export type StudentRoleFilter = "all" | StudentMemberRole | "pending";

export interface StudentMemberItem {
  id: number; // membership ID
  userId: number;
  name: string;
  email: string;
  role: StudentMemberRole;
  /** When they joined the course */
  joinedAt?: string | null;
  /** Platform roles on their account, e.g. ["student"] */
  accountRoles?: string[];
  /** When their account was created */
  accountCreatedAt?: string | null;
}

export function formatStudentsSequence(course: CourseResponseDto): string {
  return course.sequence_number
    ? `Sequence ${course.sequence_number}`
    : course.semester && course.year
    ? `${course.semester} ${course.year}`
    : "Sequence 465";
}

export function toStudentMemberItem(m: MembershipResponseDto): StudentMemberItem {
  const email = m.user?.email || "";
  const roleType =
    m.role === "TEACHING_ASSISTANT" ? "ta" : "student";
  return {
    id: m.id,
    userId: m.user?.id ?? m.id,
    name: formatUserName(m.user, "Student"),
    email,
    role: roleType,
    joinedAt: m.createdAt ?? null,
    accountRoles: m.user?.roles ? [...m.user.roles] : [],
    accountCreatedAt: m.user?.createdAt ?? null,
  };
}

/** An email invited to the course that has no account yet. */
export interface PendingInviteItem {
  id: number; // invite ID
  email: string;
}

export function toPendingInviteItem(i: CourseInviteResponseDto): PendingInviteItem {
  return { id: i.id, email: i.email };
}

export type InviteResultItem = CourseInviteResultDto;

export function describeInviteStatus(status: InviteResultItem["status"]): string {
  switch (status) {
    case "INVITED":
      return "Invited";
    case "ALREADY_INVITED":
      return "Already invited";
    case "HAS_ACCOUNT":
      return "Has an account: add them from the list above";
    case "INVALID":
      return "Not a valid email";
    case "DOMAIN_NOT_ALLOWED":
      return "Email domain is not allowed";
  }
}

export interface PlatformStudent {
  id: number;
  email: string;
  name: string;
}

export interface AddStudentsCourseOption {
  id: number;
  label: string;
}

/** Course selector shown when adding or inviting from All Students. */
export interface AddStudentsCoursePicker {
  courses: AddStudentsCourseOption[];
  selectedCourseId: number | null;
  onSelectCourse: (courseId: number) => void;
}

/** State and actions the Add Students modal renders from (see useAddStudents). */
export interface AddStudentsState {
  /** False when a course must be chosen before searching or inviting */
  hasCourse: boolean;
  searchQuery: string;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  /** Enough has been typed to search on */
  canSearch: boolean;
  isLoading: boolean;
  errorMessage: string | null;
  /** Matches who aren't in the course yet */
  students: PlatformStudent[];
  /** More match than are listed */
  hasMore: boolean;
  addingUserId: number | null;
  onAddStudent: (studentId: number) => void;
  inviteText: string;
  setInviteText: Dispatch<SetStateAction<string>>;
  isInviting: boolean;
  inviteResults: InviteResultItem[];
  onInvite: () => void;
}

/** Up to two letters for a person's avatar: "Ada Lovelace" -> "AL", "ada@x.edu" -> "A". */
export function rosterInitials(nameOrEmail: string): string {
  const words = nameOrEmail.split("@")[0].split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? "?")[0];
  return letters.toUpperCase();
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/* ---- All students (every course you teach or TA) ---- */

/** Route prefix for a course: whether you teach it or TA it. */
export type RosterViewerRole = "teacher" | "ta";

export type AllStudentsRoleFilter = "all" | StudentMemberRole;

export interface RosterCourse {
  id: number;
  title: string;
  /** "Sequence 465" or the term */
  label: string;
  role: RosterViewerRole;
  /** Null when the course's members couldn't be loaded */
  studentCount: number | null;
  taCount: number | null;
  /** Emails invited but not signed up yet; null when not loaded (TAs can't see invites) */
  pendingCount: number | null;
}

/** "Web Services · Fall 2026": the same course is often taught again */
export function courseOptionLabel(course: Pick<RosterCourse, "title" | "label">): string {
  return [course.title, course.label].filter(Boolean).join(" · ");
}

/** One course a person is in, and their role there. */
export interface RosterEnrollment {
  /** Course membership ID: what role changes and removals act on */
  membershipId: number;
  courseId: number;
  courseTitle: string;
  viewerRole: RosterViewerRole;
  role: StudentMemberRole;
  joinedAt?: string | null;
}

/** A person across all of your courses. */
export interface RosterPerson {
  userId: number;
  name: string;
  email: string;
  accountRoles?: string[];
  accountCreatedAt?: string | null;
  enrollments: RosterEnrollment[];
}

/** One course's member as a person with a single enrollment, for the shared row and modal. */
export function memberToRosterPerson(
  member: StudentMemberItem,
  course: { id: number; title: string; viewerRole: RosterViewerRole }
): RosterPerson {
  return {
    userId: member.userId,
    name: member.name,
    email: member.email,
    accountRoles: member.accountRoles,
    accountCreatedAt: member.accountCreatedAt,
    enrollments: [
      {
        membershipId: member.id,
        courseId: course.id,
        courseTitle: course.title,
        viewerRole: course.viewerRole,
        role: member.role,
        joinedAt: member.joinedAt,
      },
    ],
  };
}

/** "Student", "Teacher, Platform admin" */
export function formatAccountRoles(roles: string[] | undefined): string {
  if (!roles || roles.length === 0) return "—";
  return roles
    .map((role) => {
      const words = role.toLowerCase().replace(/_/g, " ");
      return words.charAt(0).toUpperCase() + words.slice(1);
    })
    .join(", ");
}

/** "Nov 3, 2026", or a dash when unknown. */
export function formatRosterDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** Their grades in that course when they are a student there; the course roster for a TA. */
export function enrollmentHref(userId: number, enrollment: RosterEnrollment): string {
  const course = `/${enrollment.viewerRole}/courses/${enrollment.courseId}/students`;
  return enrollment.role === "student" ? `${course}/${userId}/grades` : course;
}
