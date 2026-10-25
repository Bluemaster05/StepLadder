import type { components } from "@/lib/api/client-settings/schema";
import type { CourseResponseDto } from "@/lib/api/courses.api";
import { isStaffAccount } from "@/lib/routeAccess";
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
}

export interface ShellCourse {
  id: number;
  title: string;
  role: ShellRole;
}

export interface CurrentAssignmentInfo {
  id: number;
  title: string;
  courseId: number;
  courseTitle: string;
}

export const DEFAULT_SHELL_USER: ShellUser = {
  name: "Student Name",
  email: "",
  firstName: "",
  lastName: "",
  roles: ["student"],
  isStaff: false,
};

export function toShellUser(profile: UserResponse): ShellUser {
  return {
    name: formatUserName(profile, "Student"),
    email: profile.email,
    firstName: profile.firstName,
    lastName: profile.lastName,
    roles: profile.roles.map((role) => role.toLowerCase()),
    isStaff: isStaffAccount(profile.roles),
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
  };
}

/** The assignment id in the current route (e.g. /teacher/courses/1/assignments/5), if any. */
export function getActiveAssignmentId(pathname: string): number | null {
  const assignmentMatch = pathname.match(/\/assignments\/(\d+)/);
  return assignmentMatch ? Number(assignmentMatch[1]) : null;
}
