"use client";

import { useState, useEffect } from "react";
import { addMemberToCourse, inviteStudentsByEmail, searchStudentCandidates } from "@/lib/api/courses.api";
import { SERVER_UNREACHABLE_MESSAGE } from "@/lib/api/errorMessage";
import type {
  AddStudentsState,
  InviteResultItem,
  PlatformStudent,
} from "@/app/components/students/types";
import { formatUserName } from "@/lib/userName";

interface UseAddStudentsOptions {
  /** Null until the teacher chooses a course (e.g. from All Students). */
  courseId: number | null;
  enrolledUserIds: number[];
  onStudentsUpdated?: () => void;
}

/** The server needs this much to search on */
const MIN_SEARCH_CHARS = 2;
const SEARCH_DEBOUNCE_MS = 300;

interface SearchResults {
  courseId: number;
  query: string;
  students: PlatformStudent[];
  hasMore: boolean;
}

interface CourseInviteOutcome {
  courseId: number;
  results: InviteResultItem[];
}

interface CourseErrorState {
  courseId: number | null;
  message: string;
}

/**
 * Searches for students and enrolls them into a course for the Add Students modal, and invites
 * by email the students who have no account yet. Call it from a component that mounts when the
 * modal opens, so each opening starts empty.
 */
export function useAddStudents({
  courseId,
  enrolledUserIds,
  onStudentsUpdated,
}: UseAddStudentsOptions): AddStudentsState {
  const [results, setResults] = useState<SearchResults | null>(null);
  const [addedIdsByCourse, setAddedIdsByCourse] = useState<Record<number, number[]>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [addingUserId, setAddingUserId] = useState<number | null>(null);
  const [errorState, setErrorState] = useState<CourseErrorState | null>(null);
  const [inviteText, setInviteText] = useState("");
  const [isInviting, setIsInviting] = useState(false);
  const [inviteState, setInviteState] = useState<CourseInviteOutcome | null>(null);

  const hasCourse = courseId !== null;
  const query = searchQuery.trim();
  const canSearch = hasCourse && query.length >= MIN_SEARCH_CHARS;

  useEffect(() => {
    if (!canSearch || courseId === null) return;
    let cancelled = false;
    const targetCourseId = courseId;
    const timer = setTimeout(async () => {
      const res = await searchStudentCandidates(targetCourseId, query).catch(() => null);
      if (cancelled) return;
      if (!res?.success) {
        setErrorState({
          courseId: targetCourseId,
          message: res?.error?.message ?? SERVER_UNREACHABLE_MESSAGE,
        });
        setResults({ courseId: targetCourseId, query, students: [], hasMore: false });
        return;
      }
      setErrorState(null);
      setResults({
        courseId: targetCourseId,
        query,
        students: res.data.items.map((u) => ({ id: u.id, email: u.email, name: formatUserName(u, "Student") })),
        hasMore: res.data.hasMore,
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [canSearch, courseId, query]);

  async function handleAddStudent(studentId: number) {
    if (courseId === null) {
      setErrorState({ courseId: null, message: "Select a course first." });
      return;
    }
    const targetCourseId = courseId;
    setAddingUserId(studentId);
    setErrorState(null);
    try {
      const res = await addMemberToCourse(targetCourseId, {
        userId: studentId,
        role: "STUDENT",
      });
      if (res.success) {
        setAddedIdsByCourse((prev) => ({
          ...prev,
          [targetCourseId]: [...(prev[targetCourseId] ?? []), studentId],
        }));
        if (onStudentsUpdated) {
          onStudentsUpdated();
        }
      } else {
        setErrorState({
          courseId: targetCourseId,
          message: res.error?.message || "Failed to add student to course",
        });
      }
    } catch {
      setErrorState({
        courseId: targetCourseId,
        message: "An unexpected error occurred while adding student.",
      });
    } finally {
      setAddingUserId(null);
    }
  }

  async function handleInvite() {
    const emails = inviteText.split(/[\s,;]+/).filter(Boolean);
    if (emails.length === 0) {
      return;
    }
    if (courseId === null) {
      setErrorState({ courseId: null, message: "Select a course first." });
      return;
    }
    const targetCourseId = courseId;
    setIsInviting(true);
    setErrorState(null);
    try {
      const res = await inviteStudentsByEmail(targetCourseId, emails);
      if (res.success && res.data) {
        setInviteState({ courseId: targetCourseId, results: res.data });
        setInviteText("");
        if (res.data.some((r) => r.status === "INVITED") && onStudentsUpdated) {
          onStudentsUpdated();
        }
      } else {
        setErrorState({
          courseId: targetCourseId,
          message: res.error?.message || "Failed to invite students",
        });
      }
    } catch {
      setErrorState({
        courseId: targetCourseId,
        message: "An unexpected error occurred while inviting students.",
      });
    } finally {
      setIsInviting(false);
    }
  }

  // Results stay up while the next search runs; people drop out of them as they are added
  const addedInCourse = courseId !== null ? (addedIdsByCourse[courseId] ?? []) : [];
  const enrolled = new Set([...enrolledUserIds, ...addedInCourse]);
  const activeResults = results && results.courseId === courseId ? results : null;
  const errorMessage = errorState && errorState.courseId === courseId ? errorState.message : null;
  const inviteResults = inviteState && inviteState.courseId === courseId ? inviteState.results : [];

  return {
    hasCourse,
    searchQuery,
    setSearchQuery,
    canSearch,
    isLoading: canSearch && activeResults?.query !== query,
    errorMessage,
    students: canSearch ? (activeResults?.students ?? []).filter((s) => !enrolled.has(s.id)) : [],
    hasMore: canSearch && (activeResults?.hasMore ?? false),
    addingUserId,
    onAddStudent: handleAddStudent,
    inviteText,
    setInviteText,
    isInviting,
    inviteResults,
    onInvite: handleInvite,
  };
}
