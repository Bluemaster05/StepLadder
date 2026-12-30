import type { components } from "@/lib/api/client-settings/schema";
import type { CourseResponseDto } from "@/lib/api/courses.api";
import { canViewPlatform, isStaffAccount } from "@/lib/routeAccess";
import { formatUserName } from "@/lib/userName";

type UserResponse = components["schemas"]["UserResponseDto"];

export type ShellRole = "student" | "ta" | "teacher";

export interface ShellUser {
  name: string;
  /** Empty until the profile loads */
  email: string;
  firstName: string;
  lastName: string;
  /** Account roles, lowercased (e.g. "teacher", "platform_admin") */
  roles: string[];
  /** Teacher or platform admin: gets the teacher dashboard, grading runs and grader configs */
  isStaff: boolean;
  /** Platform admin or viewer: gets the platform monitoring pages */
  canViewPlatform: boolean;
  /** Whether they used the link sent to their email. True until the profile loads */
  emailVerified: boolean;
}

export interface ShellCourse {
  id: number;
  title: string;
  role: ShellRole;
  /** e.g. "Fall 2026", empty when the course has no term */
  term: string;
  /** Sorts terms in calendar order */
  termRank: number;
  /** e.g. "Sequence 465 · Fall 2026", empty when the course has neither */
  subtitle: string;
}

export interface CurrentAssignmentInfo {
  id: number;
  title: string;
  courseId: number;
  courseTitle: string;
}

const SEMESTER_ORDER: Record<NonNullable<CourseResponseDto["semester"]>, number> = {
  Winter: 0,
  Summer: 1,
  Fall: 2,
};

export const DEFAULT_SHELL_USER: ShellUser = {
  name: "Student Name",
  email: "",
  firstName: "",
  lastName: "",
  roles: ["student"],
  isStaff: false,
  canViewPlatform: false,
  emailVerified: true,
};

export function toShellUser(profile: UserResponse): ShellUser {
  return {
    name: formatUserName(profile, "Student"),
    email: profile.email,
    firstName: profile.firstName,
    lastName: profile.lastName,
    roles: profile.roles.map((role) => role.toLowerCase()),
    isStaff: isStaffAccount(profile.roles),
    canViewPlatform: canViewPlatform(profile.roles),
    emailVerified: !!profile.emailVerifiedAt,
  };
}

export function toShellCourse(c: CourseResponseDto): ShellCourse {
  const rawRole = (c.role ?? "STUDENT").toUpperCase();
  let roleType: ShellRole = "student";
  if (rawRole === "TEACHER") roleType = "teacher";
  else if (rawRole === "TEACHING_ASSISTANT") roleType = "ta";
  return {
    id: c.id,
    title: c.title,
    role: roleType,
    term: c.semester && c.year ? `${c.semester} ${c.year}` : "",
    termRank: c.semester && c.year ? c.year * 10 + SEMESTER_ORDER[c.semester] : 0,
    subtitle: [
      c.sequence_number ? `Sequence ${c.sequence_number}` : "",
      c.semester && c.year ? `${c.semester} ${c.year}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

/** A course's title for a list of options, with its term when another course has the same title. */
export function courseOptionLabel(course: ShellCourse, courses: ShellCourse[]): string {
  const isRepeated = courses.some((c) => c.id !== course.id && c.title === course.title);
  return isRepeated && course.term ? `${course.title} (${course.term})` : course.title;
}

/** The most recent term among the courses a user teaches, or an empty string. */
export function latestTeachingTerm(courses: ShellCourse[]): string {
  return courses
    .filter((course) => course.role === "teacher" && course.term)
    .reduce<ShellCourse | null>(
      (latest, course) => (!latest || course.termRank > latest.termRank ? course : latest),
      null
    )?.term ?? "";
}

/** The courses with one moved to the front; the same list if it is already there or isn't in it. */
export function moveCourseToFront(courses: ShellCourse[], courseId: number): ShellCourse[] {
  const course = courses.find((c) => c.id === courseId);
  if (!course || courses[0] === course) return courses;
  return [course, ...courses.filter((c) => c !== course)];
}

/** The course id in the current route (e.g. /teacher/courses/1/assignments/5), if any. */
export function getActiveCourseId(pathname: string): number | null {
  const courseMatch = pathname.match(/\/(?:teacher|student|ta)?\/?courses?\/(\d+)/);
  return courseMatch ? Number(courseMatch[1]) : null;
}

/** The assignment id in the current route (e.g. /teacher/courses/1/assignments/5), if any. */
export function getActiveAssignmentId(pathname: string): number | null {
  const assignmentMatch = pathname.match(/\/assignments\/(\d+)/);
  return assignmentMatch ? Number(assignmentMatch[1]) : null;
}
