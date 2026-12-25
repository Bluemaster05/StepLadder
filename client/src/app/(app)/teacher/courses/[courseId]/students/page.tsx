"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import {
  cancelCourseInvite,
  exportCourseGrades,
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
import { loadErrorMessage, required } from "@/lib/api/required";
import { actionErrors } from "@/lib/notifications";
import { saveFile } from "@/lib/saveFile";

const actionError = actionErrors("roster");
const exportError = actionErrors("grade-export");

interface TeacherStudentsData {
  students: StudentMemberItem[];
  /** Emails invited before they had an account */
  invites: PendingInviteItem[];
}

async function loadTeacherStudentsData(courseId: number): Promise<TeacherStudentsData> {
  const [membersRes, invitesRes] = await Promise.all([
    getCourseMembers(courseId),
    getCourseInvites(courseId),
  ]);
  return {
    students: required(membersRes).map(toStudentMemberItem),
    invites: required(invitesRes).map(toPendingInviteItem),
  };
}

export default function TeacherCourseStudentsPage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;

  const [courseTitle, setCourseTitle] = useState<string>("");
  const [sequenceSubtitle, setSequenceSubtitle] = useState<string>("");
  const [archived, setArchived] = useState<boolean>(false);
  const [students, setStudents] = useState<StudentMemberItem[]>([]);
  const [invites, setInvites] = useState<PendingInviteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  // Changing it loads the students and invites again
  const [reloadKey, setReloadKey] = useState(0);
  const reloadStudents = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    let cancelled = false;
    getCourseById(courseId)
      .then((res) => {
        if (cancelled || !res.success || !res.data) return;
        setCourseTitle(res.data.title);
        setSequenceSubtitle(formatStudentsSequence(res.data));
        setArchived(Boolean(res.data.archivedAt));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  useEffect(() => {
    let cancelled = false;
    loadTeacherStudentsData(courseId)
      .then((loaded) => {
        if (cancelled) return;
        setStudents(loaded.students);
        setInvites(loaded.invites);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(loadErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, reloadKey]);

  const handleRetry = () => {
    setLoading(true);
    setLoadError(null);
    reloadStudents();
  };

  async function handleExportGrades() {
    exportError.clear();
    setIsExporting(true);
    try {
      const res = await exportCourseGrades(courseId);
      if (res.success) saveFile(res.data.file, res.data.fileName);
      else exportError.show("Could not export grades.", { details: [res.error.message] });
    } catch {
      exportError.show("Could not export grades.");
    } finally {
      setIsExporting(false);
    }
  }

  // Handle role edit (Student <-> TA)
  async function handleToggleTaRole(student: StudentMemberItem) {
    const nextRole: "STUDENT" | "TEACHING_ASSISTANT" =
      student.role === "ta" ? "STUDENT" : "TEACHING_ASSISTANT";

    actionError.clear();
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
        actionError.show(`Could not change ${student.name}'s role.`, { details: [res.error.message] });
      }
    } catch {
      // Rollback on failure
      setStudents((prev) =>
        prev.map((s) => (s.id === student.id ? student : s))
      );
      actionError.show(`Could not change ${student.name}'s role.`);
    }
  }

  async function handleCancelInvite(invite: PendingInviteItem) {
    actionError.clear();
    // Optimistic update; on failure say why and reload to bring the row back
    setInvites((prev) => prev.filter((i) => i.id !== invite.id));
    try {
      const res = await cancelCourseInvite(invite.id);
      if (!res.success) {
        actionError.show(`Could not cancel the invite for ${invite.email}.`, { details: [res.error.message] });
        reloadStudents();
      }
    } catch {
      actionError.show(`Could not cancel the invite for ${invite.email}. Please try again.`);
      reloadStudents();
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
      archived={archived}
      students={students}
      loading={loading}
      loadError={loadError}
      onRetry={handleRetry}
      onOpenAddStudents={archived ? undefined : () => setIsAddModalOpen(true)}
      onExportGrades={handleExportGrades}
      isExporting={isExporting}
      onToggleTaRole={archived ? undefined : handleToggleTaRole}
      onRemoveStudent={archived ? undefined : handleRemoveStudent}
      isRemoving={isRemoving}
      removeError={removeError}
      invites={invites}
      onCancelInvite={archived ? undefined : handleCancelInvite}
      addStudentsModal={
        archived ? undefined : (
          <AddStudentsModalContainer
            isOpen={isAddModalOpen}
            onClose={() => setIsAddModalOpen(false)}
            courseId={courseId}
            enrolledUserIds={students.map((s) => s.userId)}
            onStudentsUpdated={reloadStudents}
          />
        )
      }
    />
  );
}
