"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import {
  getCourseById,
  getCourseMembers,
  updateMember,
} from "@/lib/api/courses.api";
import { AddStudentsModalContainer } from "./AddStudentsModalContainer";
import {
  TeacherStudentsView,
  formatStudentsSequence,
  toStudentMemberItem,
  type StudentMemberItem,
} from "@/app/components/students";

export default function TeacherCourseStudentsPage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;

  const [courseTitle, setCourseTitle] = useState<string>("Course Title");
  const [sequenceSubtitle, setSequenceSubtitle] = useState<string>("Sequence 465");
  const [students, setStudents] = useState<StudentMemberItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const loadTeacherStudentsData = useCallback(async () => {
    try {
      // 1. Fetch Course details
      const courseRes = await getCourseById(courseId);
      if (courseRes.success && courseRes.data) {
        setCourseTitle(courseRes.data.title);
        setSequenceSubtitle(formatStudentsSequence(courseRes.data));
      }

      // 2. Fetch Course Members
      const membersRes = await getCourseMembers(courseId);
      if (membersRes.success && membersRes.data) {
        setStudents(membersRes.data.map(toStudentMemberItem));
      } else {
        setStudents([]);
      }
    } catch {
      setStudents([]);
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadTeacherStudentsData();
  }, [loadTeacherStudentsData]);

  // Handle role edit (Student <-> TA)
  async function handleToggleTaRole(student: StudentMemberItem) {
    const nextRole: "STUDENT" | "TEACHING_ASSISTANT" =
      student.role === "ta" ? "STUDENT" : "TEACHING_ASSISTANT";

    // Optimistic update
    setStudents((prev) =>
      prev.map((s) =>
        s.id === student.id
          ? { ...s, role: nextRole === "TEACHING_ASSISTANT" ? "ta" : "student" }
          : s
      )
    );

    try {
      const res = await updateMember(student.id, { role: nextRole });
      if (!res.success) {
        // Rollback on error
        setStudents((prev) =>
          prev.map((s) => (s.id === student.id ? student : s))
        );
      }
    } catch {
      // Rollback on failure
      setStudents((prev) =>
        prev.map((s) => (s.id === student.id ? student : s))
      );
    }
  }

  return (
    <TeacherStudentsView
      courseId={courseId}
      courseTitle={courseTitle}
      sequenceSubtitle={sequenceSubtitle}
      students={students}
      loading={loading}
      onOpenAddStudents={() => setIsAddModalOpen(true)}
      onToggleTaRole={handleToggleTaRole}
      addStudentsModal={
        <AddStudentsModalContainer
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          courseId={courseId}
          enrolledUserIds={students.map((s) => s.userId)}
          onStudentsUpdated={loadTeacherStudentsData}
        />
      }
    />
  );
}
