"use client";

import { useMemo, useState } from "react";
import { useAddStudents } from "@/lib/hooks/useAddStudents";
import {
  AddStudentsModal,
  courseOptionLabel,
  type RosterCourse,
  type RosterPerson,
} from "@/app/components/students";

export interface AddStudentsToCourseModalContainerProps {
  isOpen: boolean;
  onClose: () => void;
  courses: RosterCourse[];
  people: RosterPerson[];
  /** Pre-selected when the All Students page is already filtered to a taught course. */
  initialCourseId?: number | null;
  onStudentsUpdated?: () => void;
}

/**
 * Container for the Add Students modal on the All Students page. Mounts the inner form only while
 * open so every opening starts fresh and typing in the modal doesn't re-render the roster page.
 */
export function AddStudentsToCourseModalContainer({
  isOpen,
  ...props
}: AddStudentsToCourseModalContainerProps) {
  if (!isOpen) return null;

  return <AddStudentsToCourseModalInner {...props} />;
}

function AddStudentsToCourseModalInner({
  onClose,
  courses,
  people,
  initialCourseId = null,
  onStudentsUpdated,
}: Omit<AddStudentsToCourseModalContainerProps, "isOpen">) {
  const teacherCourses = useMemo(
    () =>
      courses
        .filter((course) => course.role === "teacher")
        .map((course) => ({
          id: course.id,
          label: courseOptionLabel(course),
        })),
    [courses]
  );

  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(() =>
    initialCourseId !== null && teacherCourses.some((course) => course.id === initialCourseId)
      ? initialCourseId
      : null
  );

  const enrolledUserIds = useMemo(() => {
    if (selectedCourseId === null) return [];
    return people
      .filter((person) => person.enrollments.some((enrollment) => enrollment.courseId === selectedCourseId))
      .map((person) => person.userId);
  }, [people, selectedCourseId]);

  const state = useAddStudents({
    courseId: selectedCourseId,
    enrolledUserIds,
    onStudentsUpdated,
  });

  return (
    <AddStudentsModal
      isOpen
      onClose={onClose}
      state={state}
      coursePicker={{
        courses: teacherCourses,
        selectedCourseId,
        onSelectCourse: setSelectedCourseId,
      }}
    />
  );
}
