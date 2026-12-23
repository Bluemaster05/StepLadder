"use client";

import { useState, useEffect, useMemo } from "react";
import { getUsers } from "@/lib/api/users.api";
import { addMemberToCourse, inviteStudentsByEmail } from "@/lib/api/courses.api";
import type {
  AddStudentsState,
  InviteResultItem,
  PlatformStudent,
} from "@/app/components/students/types";
import { formatUserName } from "@/lib/userName";

/** Everyone on the platform with the student role. Throws with a message to show. */
async function loadPlatformStudents(): Promise<PlatformStudent[]> {
  const res = await getUsers().catch(() => null);
  if (!res) throw new Error("An unexpected error occurred while loading students.");
  if (!res.success || !res.data) {
    throw new Error(res.error?.message || "Failed to load student users");
  }
  return res.data
    .filter((u) => u.roles.includes("STUDENT"))
    .map((u) => ({
      id: u.id,
      email: u.email,
      name: formatUserName(u, "Student"),
    }));
}

interface UseAddStudentsOptions {
  courseId: number;
  enrolledUserIds: number[];
  onStudentsUpdated?: () => void;
}

/**
 * Loads platform students and enrolls them into a course for the Add Students modal, and
 * invites by email the students who have no account yet. Call it from a component that mounts
 * when the modal opens: that is when it loads, and each opening starts empty.
 */
export function useAddStudents({
  courseId,
  enrolledUserIds,
  onStudentsUpdated,
}: UseAddStudentsOptions): AddStudentsState {
  const [platformStudents, setPlatformStudents] = useState<PlatformStudent[]>([]);
  const [addedIds, setAddedIds] = useState<Set<number>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [addingUserId, setAddingUserId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [inviteText, setInviteText] = useState("");
  const [isInviting, setIsInviting] = useState(false);
  const [inviteResults, setInviteResults] = useState<InviteResultItem[]>([]);

  const enrolledIds = useMemo(() => {
    const combined = new Set(enrolledUserIds);
    addedIds.forEach((id) => combined.add(id));
    return combined;
  }, [enrolledUserIds, addedIds]);

  useEffect(() => {
    let cancelled = false;
    loadPlatformStudents()
      .then((loaded) => {
        if (!cancelled) setPlatformStudents(loaded);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load student users");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleAddStudent(studentId: number) {
    setAddingUserId(studentId);
    setErrorMessage(null);
    try {
      const res = await addMemberToCourse(courseId, {
        userId: studentId,
        role: "STUDENT",
      });
      if (res.success) {
        setAddedIds((prev) => new Set([...prev, studentId]));
        if (onStudentsUpdated) {
          onStudentsUpdated();
        }
      } else {
        setErrorMessage(res.error?.message || "Failed to add student to course");
      }
    } catch {
      setErrorMessage("An unexpected error occurred while adding student.");
    } finally {
      setAddingUserId(null);
    }
  }

  async function handleInvite() {
    const emails = inviteText.split(/[\s,;]+/).filter(Boolean);
    if (emails.length === 0) {
      return;
    }
    setIsInviting(true);
    setErrorMessage(null);
    try {
      const res = await inviteStudentsByEmail(courseId, emails);
      if (res.success && res.data) {
        setInviteResults(res.data);
        setInviteText("");
        if (res.data.some((r) => r.status === "INVITED") && onStudentsUpdated) {
          onStudentsUpdated();
        }
      } else {
        setErrorMessage(res.error?.message || "Failed to invite students");
      }
    } catch {
      setErrorMessage("An unexpected error occurred while inviting students.");
    } finally {
      setIsInviting(false);
    }
  }

  const filteredStudents = useMemo(() => {
    const availableStudents = platformStudents.filter(
      (s) => !enrolledIds.has(s.id)
    );
    if (!searchQuery.trim()) return availableStudents;
    const q = searchQuery.toLowerCase().trim();
    return availableStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q)
    );
  }, [platformStudents, enrolledIds, searchQuery]);

  return {
    searchQuery,
    setSearchQuery,
    isLoading,
    errorMessage,
    filteredStudents,
    enrolledIds,
    addingUserId,
    onAddStudent: handleAddStudent,
    inviteText,
    setInviteText,
    isInviting,
    inviteResults,
    onInvite: handleInvite,
  };
}
