"use client";

import { useEffect, useState } from "react";
import {
  getCourseInvites,
  getCourseMembers,
  getCourses,
  type CourseResponseDto,
} from "@/lib/api/courses.api";
import type { ApiResponse } from "@/lib/api/types/ApiResponse.type";
import {
  AllStudentsView,
  toStudentMemberItem,
  type RosterCourse,
  type RosterPerson,
  type RosterViewerRole,
} from "@/app/components/students";

interface AllStudentsData {
  people: RosterPerson[];
  courses: RosterCourse[];
}

/** Runs one request; a failure leaves just that part of the page empty. */
async function attempt<T>(load: () => Promise<ApiResponse<T>>): Promise<T | null> {
  try {
    const res = await load();
    return res.success ? res.data : null;
  } catch {
    return null;
  }
}

/** Courses the user teaches or TAs, and the route prefix for each. */
function staffRole(course: CourseResponseDto): RosterViewerRole | null {
  const role = (course.role ?? "TEACHER").toUpperCase();
  if (role === "TEACHER") return "teacher";
  if (role === "TEACHING_ASSISTANT") return "ta";
  return null;
}

function courseLabel(course: CourseResponseDto): string {
  if (course.sequence_number) return `Sequence ${course.sequence_number}`;
  return course.semester && course.year ? `${course.semester} ${course.year}` : "";
}

async function loadTeacherStudentsOverviewData(): Promise<AllStudentsData> {
  const courses = ((await attempt(getCourses)) ?? []).flatMap((course) => {
    const role = staffRole(course);
    return role ? [{ course, role }] : [];
  });

  // Only teachers can see a course's invites
  const [rosters, inviteLists] = await Promise.all([
    Promise.all(courses.map(({ course }) => attempt(() => getCourseMembers(course.id)))),
    Promise.all(
      courses.map(({ course, role }) =>
        role === "teacher" ? attempt(() => getCourseInvites(course.id)) : Promise.resolve(null)
      )
    ),
  ]);

  const people = new Map<number, RosterPerson>();
  courses.forEach(({ course, role }, index) => {
    for (const member of (rosters[index] ?? []).map(toStudentMemberItem)) {
      const person = people.get(member.userId) ?? {
        userId: member.userId,
        name: member.name,
        email: member.email,
        enrollments: [],
      };
      person.enrollments.push({
        courseId: course.id,
        courseTitle: course.title,
        viewerRole: role,
        role: member.role,
      });
      people.set(member.userId, person);
    }
  });

  return {
    people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)),
    courses: courses.map(({ course, role }, index) => {
      const members = rosters[index];
      const tas = members ? members.filter((m) => m.role === "TEACHING_ASSISTANT").length : null;
      return {
        id: course.id,
        title: course.title,
        label: courseLabel(course),
        role,
        studentCount: members && tas !== null ? members.length - tas : null,
        taCount: tas,
        pendingCount: inviteLists[index]?.length ?? null,
      };
    }),
  };
}

export default function TeacherStudentsOverviewPage() {
  const [data, setData] = useState<AllStudentsData>({ people: [], courses: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    loadTeacherStudentsOverviewData()
      .then((loaded) => {
        if (!cancelled) setData(loaded);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <AllStudentsView loading={loading} {...data} />;
}
