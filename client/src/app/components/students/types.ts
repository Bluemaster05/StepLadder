import type { Dispatch, SetStateAction } from "react";
import type { CourseResponseDto, MembershipResponseDto } from "@/lib/api/courses.api";

export type StudentMemberRole = "student" | "ta";

export type StudentRoleFilter = "all" | StudentMemberRole;

export interface StudentMemberItem {
  id: number; // membership ID
  userId: number;
  name: string;
  email: string;
  role: StudentMemberRole;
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
  const handle = email.split("@")[0] || "Student";
  const formattedName =
    handle.charAt(0).toUpperCase() + handle.slice(1);
  const roleType =
    m.role === "TEACHING_ASSISTANT" ? "ta" : "student";
  return {
    id: m.id,
    userId: m.user?.id ?? m.id,
    name: formattedName,
    email,
    role: roleType,
  };
}

export interface PlatformStudent {
  id: number;
  email: string;
  name: string;
}

/** State and actions the Add Students modal renders from (see useAddStudents). */
export interface AddStudentsState {
  searchQuery: string;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  isLoading: boolean;
  errorMessage: string | null;
  filteredStudents: PlatformStudent[];
  enrolledIds: Set<number>;
  addingUserId: number | null;
  onAddStudent: (studentId: number) => void;
}
