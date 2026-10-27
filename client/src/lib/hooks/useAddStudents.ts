"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { getUsers } from "@/lib/api/users.api";
import { addMemberToCourse, inviteStudentsByEmail } from "@/lib/api/courses.api";
import type {
  AddStudentsState,
  InviteResultItem,
  PlatformStudent,
} from "@/app/components/students/types";
import { formatUserName } from "@/lib/userName";

interface UseAddStudentsOptions {
  isOpen: boolean;
  courseId: number;
  enrolledUserIds: number[];
  onStudentsUpdated?: () => void;
}

/**
 * Loads platform students and enrolls them into a course for the Add Students modal, and
 * invites by email the students who have no account yet.
 */
export function useAddStudents({
  isOpen,
  courseId,
  enrolledUserIds,
  onStudentsUpdated,
}: UseAddStudentsOptions): AddStudentsState {
  const [platformStudents, setPlatformStudents] = useState<PlatformStudent[]>([]);
  const [addedIds, setAddedIds] = useState<Set<number>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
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

  const loadPlatformStudents = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await getUsers();
      if (res.success && res.data) {
        // Filter users whose platform role is STUDENT
        const students = res.data
          .filter((u) => u.roles.includes("STUDENT"))
          .map((u) => ({
            id: u.id,
            email: u.email,
            name: formatUserName(u, "Student"),
          }));
        setPlatformStudents(students);
      } else {
        setErrorMessage(res.error?.message || "Failed to load student users");
      }
    } catch {
      setErrorMessage("An unexpected error occurred while loading students.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Fetch all students in the web app on open
  useEffect(() => {
    if (isOpen) {
      setSearchQuery("");
      setInviteText("");
      setInviteResults([]);
      setAddedIds(new Set());
      loadPlatformStudents();
    }
  }, [isOpen, loadPlatformStudents]);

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
