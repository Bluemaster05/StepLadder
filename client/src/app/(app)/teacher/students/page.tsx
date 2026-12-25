"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getCourses,
  removeMemberFromCourse,
  updateMember,
  type CourseResponseDto,
} from "@/lib/api/courses.api";
import { getTeacherPeople } from "@/lib/api/teacher-overview.api";
import { formatUserName } from "@/lib/userName";
import { AddStudentsToCourseModalContainer } from "./AddStudentsToCourseModalContainer";
import {
  AllStudentsView,
  type RosterCourse,
  type RosterEnrollment,
  type RosterPerson,
  type RosterViewerRole,
} from "@/app/components/students";
import { loadErrorMessage, required } from "@/lib/api/required";
import { actionErrors } from "@/lib/notifications";

const actionError = actionErrors("roster");
const refreshError = actionErrors("roster-refresh");

interface AllStudentsData {
  people: RosterPerson[];
  courses: RosterCourse[];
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
  const [coursesRes, overviewRes] = await Promise.all([getCourses(), getTeacherPeople()]);
  const overview = required(overviewRes);
  const courses = required(coursesRes).flatMap((course) => {
    const role = staffRole(course);
    return role ? [{ course, role }] : [];
  });

  const courseOrder = new Map(courses.map(({ course }, index) => [course.id, index]));

  const people = overview.people.flatMap((person): RosterPerson[] => {
    const enrollments = person.enrollments
      .flatMap(({ membershipId, courseId, role, joinedAt }): RosterEnrollment[] => {
        const entry = courses[courseOrder.get(courseId) ?? -1];
        if (!entry) return [];
        return [
          {
            membershipId,
            joinedAt,
            courseId,
            courseTitle: entry.course.title,
            viewerRole: entry.role,
            role: role === "TEACHING_ASSISTANT" ? "ta" : "student",
          },
        ];
      })
      .sort((a, b) => (courseOrder.get(a.courseId) ?? 0) - (courseOrder.get(b.courseId) ?? 0));
    if (enrollments.length === 0) return [];
    return [
      {
        userId: person.userId,
        name: formatUserName(person, "Student"),
        email: person.email,
        accountRoles: person.roles,
        accountCreatedAt: person.createdAt,
        enrollments,
      },
    ];
  });

  const invitesByCourse = new Map(overview.invites.map(({ courseId, count }) => [courseId, count]));
  const rosterCourses = courses.map(({ course, role }): RosterCourse => ({
    id: course.id,
    title: course.title,
    label: courseLabel(course),
    role,
    studentCount: 0,
    taCount: 0,
    pendingCount: invitesByCourse.get(course.id) ?? 0,
  }));
  return {
    people: people.sort((a, b) => a.name.localeCompare(b.name)),
    courses: recount(rosterCourses, people),
  };
}

/** Sets one membership's role, leaving everyone else as they were. */
function withRole(people: RosterPerson[], membershipId: number, role: RosterEnrollment["role"]): RosterPerson[] {
  return people.map((person) =>
    person.enrollments.some((e) => e.membershipId === membershipId)
      ? {
          ...person,
          enrollments: person.enrollments.map((e) => (e.membershipId === membershipId ? { ...e, role } : e)),
        }
      : person
  );
}

/** Student and TA counts per course, recounted after a change. */
function recount(courses: RosterCourse[], people: RosterPerson[]): RosterCourse[] {
  return courses.map((course) => {
    if (course.studentCount === null) return course;
    const roles = people.flatMap((p) => p.enrollments.filter((e) => e.courseId === course.id).map((e) => e.role));
    return {
      ...course,
      studentCount: roles.filter((role) => role === "student").length,
      taCount: roles.filter((role) => role === "ta").length,
    };
  });
}

export default function TeacherStudentsOverviewPage() {
  const [data, setData] = useState<AllStudentsData>({ people: [], courses: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Changing it loads the page again
  const [reloadKey, setReloadKey] = useState(0);
  const hasLoadedRef = useRef(false);
  const [addModalState, setAddModalState] = useState<{ open: boolean; courseId: number | null }>({
    open: false,
    courseId: null,
  });
  const [busyMembershipId, setBusyMembershipId] = useState<number | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const reloadStudents = useCallback(() => setReloadKey((key) => key + 1), []);

  function applyPeople(update: (people: RosterPerson[]) => RosterPerson[]) {
    setData((prev) => {
      const people = update(prev.people);
      return { people, courses: recount(prev.courses, people) };
    });
  }

  // Student <-> TA in one course; shown at once, put back if the request fails
  async function handleToggleTaRole(person: RosterPerson, enrollment: RosterEnrollment) {
    const nextRole = enrollment.role === "ta" ? "student" : "ta";
    actionError.clear();
    setBusyMembershipId(enrollment.membershipId);
    applyPeople((people) => withRole(people, enrollment.membershipId, nextRole));
    const failure = await updateMember(enrollment.membershipId, {
      role: nextRole === "ta" ? "TEACHING_ASSISTANT" : "STUDENT",
    }).then(
      (res) => (res.success ? null : res.error.message),
      loadErrorMessage
    );
    if (failure) {
      applyPeople((people) => withRole(people, enrollment.membershipId, enrollment.role));
      actionError.show(`Could not change ${person.name}'s role in ${enrollment.courseTitle}.`, { details: [failure] });
    }
    setBusyMembershipId(null);
  }

  async function handleRemoveMember(person: RosterPerson, enrollment: RosterEnrollment) {
    setRemoveError(null);
    setIsRemoving(true);
    try {
      const res = await removeMemberFromCourse(enrollment.membershipId);
      if (!res.success) {
        setRemoveError(res.error?.message || `Could not remove ${person.name} from ${enrollment.courseTitle}.`);
        return false;
      }
      applyPeople((people) =>
        people.flatMap((p) => {
          const enrollments = p.enrollments.filter((e) => e.membershipId !== enrollment.membershipId);
          return enrollments.length > 0 ? [{ ...p, enrollments }] : [];
        })
      );
      return true;
    } catch {
      setRemoveError(`Could not remove ${person.name} from ${enrollment.courseTitle}. Please try again.`);
      return false;
    } finally {
      setIsRemoving(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    loadTeacherStudentsOverviewData()
      .then((loaded) => {
        if (cancelled) return;
        hasLoadedRef.current = true;
        refreshError.clear();
        setData(loaded);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = loadErrorMessage(err);
        if (hasLoadedRef.current) {
          refreshError.show("Could not refresh students.", { details: [message] });
        } else {
          setLoadError(message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const handleRetry = () => {
    hasLoadedRef.current = false;
    setLoading(true);
    setLoadError(null);
    reloadStudents();
  };

  return (
    <AllStudentsView
      loading={loading}
      loadError={loadError}
      onRetry={handleRetry}
      {...data}
      onOpenAddStudents={(courseId) => setAddModalState({ open: true, courseId: courseId ?? null })}
      addStudentsModal={
        <AddStudentsToCourseModalContainer
          isOpen={addModalState.open}
          onClose={() => setAddModalState({ open: false, courseId: null })}
          courses={data.courses}
          people={data.people}
          initialCourseId={addModalState.courseId}
          onStudentsUpdated={reloadStudents}
        />
      }
      onToggleTaRole={handleToggleTaRole}
      onRemoveMember={handleRemoveMember}
      isRemoving={isRemoving}
      removeError={removeError}
      busyMembershipId={busyMembershipId}
    />
  );
}
