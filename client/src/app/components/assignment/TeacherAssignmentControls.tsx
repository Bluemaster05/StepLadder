'use client';

import { useState } from 'react';
import { ConfirmPublishModal } from './ConfirmPublishModal';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface TeacherAssignmentControlsProps {
  assignmentTitle?: string;
  isPublished?: boolean;
  isPublishing: boolean;
  isEditMode: boolean;
  onTogglePublish: () => void;
  onToggleEditMode: () => void;
}

export function TeacherAssignmentControls({
  assignmentTitle,
  isPublished,
  isPublishing,
  isEditMode,
  onTogglePublish,
  onToggleEditMode,
}: TeacherAssignmentControlsProps) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  const handlePublishClick = () => {
    if (isPublished) {
      onTogglePublish();
    } else {
      setIsConfirmOpen(true);
    }
  };

  const handleConfirmPublish = () => {
    setIsConfirmOpen(false);
    onTogglePublish();
  };

  return (
    <div className={styles.teacherControls}>
      <button
        type="button"
        className={`${styles.publishBtn} ${isPublished ? styles.publishBtnPublished : ''
          }`}
        onClick={handlePublishClick}
        disabled={isPublishing}
        title={
          isPublished
            ? 'Assignment is published to students (click to unpublish)'
            : 'Publish assignment to make it visible to students'
        }
      >
        {isPublished ? (
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        ) : (
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
        <span>
          {isPublishing
            ? 'Updating...'
            : isPublished
              ? 'Published'
              : 'Publish to Students'}
        </span>
      </button>

      {/* Edit mode toggle */}
      <button
        type="button"
        className={`${styles.editModeBtn} ${isEditMode ? styles.editModeBtnActive : ''
          }`}
        onClick={onToggleEditMode}
        title={
          isEditMode
            ? 'Exit edit mode'
            : 'Enable edit mode to view and edit all steps'
        }
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
        </svg>
        <span>{isEditMode ? 'Exit Editing Mode' : 'Edit Mode'}</span>
      </button>

      <ConfirmPublishModal
        isOpen={isConfirmOpen}
        assignmentTitle={assignmentTitle}
        isPublishing={isPublishing}
        onConfirm={handleConfirmPublish}
        onClose={() => setIsConfirmOpen(false)}
      />
    </div>
  );
}
