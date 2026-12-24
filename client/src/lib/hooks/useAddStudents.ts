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
  courseId: number;
  enrolledUserIds: number[];
  onStudentsUpdated?: () => void;
}

/** The server needs this much to search on */
const MIN_SEARCH_CHARS = 2;
const SEARCH_DEBOUNCE_MS = 300;

interface SearchResults {
  query: string;
  students: PlatformStudent[];
  hasMore: boolean;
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
  const [addedIds, setAddedIds] = useState<Set<number>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [addingUserId, setAddingUserId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [inviteText, setInviteText] = useState("");
  const [isInviting, setIsInviting] = useState(false);
  const [inviteResults, setInviteResults] = useState<InviteResultItem[]>([]);

  const query = searchQuery.trim();
  const canSearch = query.length >= MIN_SEARCH_CHARS;

  useEffect(() => {
    if (!canSearch) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const res = await searchStudentCandidates(courseId, query).catch(() => null);
      if (cancelled) return;
      if (!res?.success) {
        setErrorMessage(res?.error?.message ?? SERVER_UNREACHABLE_MESSAGE);
        setResults({ query, students: [], hasMore: false });
        return;
      }
      setErrorMessage(null);
      setResults({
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

  // Results stay up while the next search runs; people drop out of them as they are added
  const enrolled = new Set([...enrolledUserIds, ...addedIds]);

  return {
    searchQuery,
    setSearchQuery,
    canSearch,
    isLoading: canSearch && results?.query !== query,
    errorMessage,
    students: canSearch ? (results?.students ?? []).filter((s) => !enrolled.has(s.id)) : [],
    hasMore: canSearch && (results?.hasMore ?? false),
    addingUserId,
    onAddStudent: handleAddStudent,
    inviteText,
    setInviteText,
    isInviting,
    inviteResults,
    onInvite: handleInvite,
  };
}
