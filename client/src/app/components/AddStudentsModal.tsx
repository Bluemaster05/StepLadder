"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import styles from "./AddStudentsModal.module.css";
import { getUsers } from "@/lib/api/users.api";
import { addMemberToCourse } from "@/lib/api/courses.api";

interface PlatformStudent {
  id: number;
  email: string;
  name: string;
}

interface AddStudentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  courseId: number;
  enrolledUserIds: number[];
  onStudentsUpdated?: () => void;
}

export function AddStudentsModal({
  isOpen,
  onClose,
  courseId,
  enrolledUserIds,
  onStudentsUpdated,
}: AddStudentsModalProps) {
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
          .filter((u) => u.role === "STUDENT")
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

  // Handle ESC key to close modal
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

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

  if (!isOpen) return null;

  return (
    <div
      className={styles.backdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-students-modal-title"
    >
      <div className={styles.modalContainer}>
        {/* Close Button */}
        <button
          type="button"
          className={styles.closeButton}
          onClick={onClose}
          aria-label="Close add students dialog"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        {/* Title Row */}
        <div className={styles.titleRow}>
          <h2 id="add-students-modal-title" className={styles.title}>
            Add Students
          </h2>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>

        {/* Error message */}
        {errorMessage && (
          <div className={styles.errorMessage} role="alert">
            {errorMessage}
          </div>
        )}

        {/* Search Bar */}
        <div className={styles.searchContainer}>
          <div className={styles.searchIcon} aria-hidden="true">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </div>
          <input
            type="text"
            className={styles.searchInput}
            placeholder="Search students by email or name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoFocus
          />
        </div>

        {/* Students List */}
        {isLoading ? (
          <div className={styles.loadingState}>Loading students...</div>
        ) : filteredStudents.length === 0 ? (
          <div className={styles.emptyState}>
            {searchQuery
              ? "No students match your search."
              : "No students registered on the platform."}
          </div>
        ) : (
          <div className={styles.studentsList}>
            {filteredStudents.map((student) => {
              const isEnrolled = enrolledIds.has(student.id);
              const isAdding = addingUserId === student.id;

              return (
                <div key={student.id} className={styles.studentItem}>
                  <div className={styles.studentDetails}>
                    <span className={styles.studentName}>{student.name}</span>
                    <span className={styles.studentEmail}>{student.email}</span>
                  </div>

                  <div>
                    {isEnrolled ? (
                      <div className={styles.enrolledBadge}>
                        <span
                          className={styles.enrolledDot}
                          aria-hidden="true"
                        />
                        <span>Enrolled</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={styles.addButton}
                        disabled={isAdding}
                        onClick={() => handleAddStudent(student.id)}
                      >
                        {isAdding ? "Adding..." : "+ Add to class"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
