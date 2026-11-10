"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import {
  cancelCourseInvite,
  getCourseById,
  getCourseInvites,
  getCourseMembers,
  removeMemberFromCourse,
  updateMember,
} from "@/lib/api/courses.api";
import { AddStudentsModalContainer } from "./AddStudentsModalContainer";
import {
  TeacherStudentsView,
  formatStudentsSequence,
  toPendingInviteItem,
  toStudentMemberItem,
  type PendingInviteItem,
  type StudentMemberItem,
} from "@/app/components/students";

export default function TeacherCourseStudentsPage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;

  const [courseTitle, setCourseTitle] = useState<string>("Course Title");
  const [sequenceSubtitle, setSequenceSubtitle] = useState<string>("Sequence 465");
  const [students, setStudents] = useState<StudentMemberItem[]>([]);
  const [invites, setInvites] = useState<PendingInviteItem[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const loadTeacherStudentsData = useCallback(async () => {
    try {
      // 1. Fetch Course details
      const courseRes = await getCourseById(courseId);
      if (courseRes.success && courseRes.data) {
        setCourseTitle(courseRes.data.title);
        setSequenceSubtitle(formatStudentsSequence(courseRes.data));
      }

      // 2. Fetch Course Members, and the emails invited before they had an account
      const [membersRes, invitesRes] = await Promise.all([
        getCourseMembers(courseId),
        getCourseInvites(courseId),
      ]);
      if (membersRes.success && membersRes.data) {
        setStudents(membersRes.data.map(toStudentMemberItem));
      } else {
        setStudents([]);
      }
      setInvites(
        invitesRes.success && invitesRes.data
          ? invitesRes.data.map(toPendingInviteItem)
          : []
      );
    } catch {
      setStudents([]);
      setInvites([]);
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

  async function handleCancelInvite(invite: PendingInviteItem) {
    // Optimistic update; on failure say why and reload to bring the row back
    setErrorMessage(null);
    setInvites((prev) => prev.filter((i) => i.id !== invite.id));
    try {
      const res = await cancelCourseInvite(invite.id);
      if (!res.success) {
        setErrorMessage(
          `Could not cancel the invite for ${invite.email}: ${
            res.error?.message || "Failed to cancel invite"
          }`
        );
        loadTeacherStudentsData();
      }
    } catch {
      setErrorMessage(
        `Could not cancel the invite for ${invite.email}. Please try again.`
      );
      loadTeacherStudentsData();
    }
  }

  async function handleRemoveStudent(student: StudentMemberItem) {
    setRemoveError(null);
    setIsRemoving(true);
    try {
      const res = await removeMemberFromCourse(student.id);
      if (!res.success) {
        setRemoveError(
          res.error?.message || `Could not remove ${student.name} from the course.`
        );
        return false;
      }
      setStudents((prev) => prev.filter((s) => s.id !== student.id));
      return true;
    } catch {
      setRemoveError(
        `Could not remove ${student.name} from the course. Please try again.`
      );
      return false;
    } finally {
      setIsRemoving(false);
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
      onRemoveStudent={handleRemoveStudent}
      isRemoving={isRemoving}
      removeError={removeError}
      invites={invites}
      onCancelInvite={handleCancelInvite}
      errorMessage={errorMessage}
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
