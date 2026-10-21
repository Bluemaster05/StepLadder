"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { getUsers } from "@/lib/api/users.api";
import { addMemberToCourse } from "@/lib/api/courses.api";
import type { AddStudentsState, PlatformStudent } from "@/app/components/students/types";

interface UseAddStudentsOptions {
  isOpen: boolean;
  courseId: number;
  enrolledUserIds: number[];
  onStudentsUpdated?: () => void;
}

/**
 * Loads platform students and enrolls them into a course for the Add Students modal.
 */
export function useAddStudents({
  isOpen,
  courseId,
  enrolledUserIds,
  onStudentsUpdated,
}: UseAddStudentsOptions): AddStudentsState {
  const [platformStudents, setPlatformStudents] = useState<PlatformStudent[]>([]);
  const [enrolledIds, setEnrolledIds] = useState<Set<number>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [addingUserId, setAddingUserId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Sync enrolled IDs prop to state
  useEffect(() => {
    setEnrolledIds(new Set(enrolledUserIds));
  }, [enrolledUserIds]);

  const loadPlatformStudents = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await getUsers();
      if (res.success && res.data) {
        // Filter users whose platform role is STUDENT
        const students = res.data
          .filter((u) => u.roles.includes("STUDENT"))
          .map((u) => {
            const email = u.email || "";
            const handle = email.split("@")[0] || "Student";
            const formattedName =
              handle.charAt(0).toUpperCase() + handle.slice(1);
            return {
              id: u.id,
              email: u.email,
              name: formattedName,
            };
          });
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
        setEnrolledIds((prev) => new Set([...prev, studentId]));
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

  const filteredStudents = useMemo(() => {
    if (!searchQuery.trim()) return platformStudents;
    const q = searchQuery.toLowerCase().trim();
    return platformStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q)
    );
  }, [platformStudents, searchQuery]);

  return {
    searchQuery,
    setSearchQuery,
    isLoading,
    errorMessage,
    filteredStudents,
    enrolledIds,
    addingUserId,
    onAddStudent: handleAddStudent,
  };
}
