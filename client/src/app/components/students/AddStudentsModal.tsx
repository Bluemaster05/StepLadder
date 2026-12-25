"use client";

import React, { useEffect } from "react";
import { describeInviteStatus, type AddStudentsState } from "./types";
import styles from "./AddStudentsModal.module.css";

export interface AddStudentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  state: AddStudentsState;
}

export function AddStudentsModal({ isOpen, onClose, state }: AddStudentsModalProps) {
  const {
    searchQuery,
    setSearchQuery,
    canSearch,
    isLoading,
    errorMessage,
    students,
    hasMore,
    addingUserId,
    onAddStudent,
    inviteText,
    setInviteText,
    isInviting,
    inviteResults,
    onInvite,
  } = state;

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
            maxLength={100}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoFocus
          />
        </div>

        {/* Students List */}
        {!canSearch ? (
          <div className={styles.emptyState}>
            Type at least 2 letters of a name or email to find students.
          </div>
        ) : students.length === 0 ? (
          <div className={isLoading ? styles.loadingState : styles.emptyState}>
            {isLoading
              ? "Searching..."
              : "No one matches who isn't already in this course."}
          </div>
        ) : (
          <div className={styles.studentsList} aria-busy={isLoading}>
            {students.map((student) => {
              const isAdding = addingUserId === student.id;

              return (
                <div key={student.id} className={styles.studentItem}>
                  <div className={styles.studentDetails}>
                    <span className={styles.studentName}>{student.name}</span>
                    <span className={styles.studentEmail}>{student.email}</span>
                  </div>

                  <div>
                    <button
                      type="button"
                      className={styles.addButton}
                      disabled={isAdding}
                      onClick={() => onAddStudent(student.id)}
                    >
                      {isAdding ? "Adding..." : "+ Add to class"}
                    </button>
                  </div>
                </div>
              );
            })}
            {hasMore && (
              <p className={styles.moreHint}>
                Only the first matches are listed. Keep typing to narrow them
                down.
              </p>
            )}
          </div>
        )}

        {/* Invite students who have no account yet */}
        <form
          className={styles.inviteSection}
          onSubmit={(e) => {
            e.preventDefault();
            onInvite();
          }}
        >
          <label htmlFor="invite-emails" className={styles.inviteLabel}>
            Not signed up yet? Invite by email
          </label>
          <p className={styles.inviteHint}>
            They join this course when they create an account. Separate emails
            with commas or new lines.
          </p>
          <div className={styles.inviteRow}>
            <textarea
              id="invite-emails"
              className={styles.inviteInput}
              rows={2}
              placeholder="student@example.com"
              value={inviteText}
              onChange={(e) => setInviteText(e.target.value)}
            />
            <button
              type="submit"
              className={styles.addButton}
              disabled={isInviting || !inviteText.trim()}
            >
              {isInviting ? "Inviting..." : "Invite"}
            </button>
          </div>
          {inviteResults.length > 0 && (
            <ul className={styles.inviteResults} aria-live="polite">
              {inviteResults.map((result) => (
                <li key={result.email} className={styles.inviteResult}>
                  <span className={styles.studentEmail}>{result.email}</span>
                  <span
                    className={
                      result.status === "INVITED"
                        ? styles.inviteResultOk
                        : styles.inviteResultSkipped
                    }
                  >
                    {describeInviteStatus(result.status)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </form>
      </div>
    </div>
  );
}
