'use client';

import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface TeacherAssignmentControlsProps {
  assignmentTitle?: string;
  isPublished?: boolean;
  isPublishing?: boolean;
  isEditMode: boolean;
  onTogglePublish?: () => void;
  onToggleEditMode: () => void;
}

export function TeacherAssignmentControls({
  isEditMode,
  onToggleEditMode,
}: TeacherAssignmentControlsProps) {
  return (
    <div className={styles.teacherControls}>
      {/* Edit mode toggle */}
      <button
        type="button"
        className={`${styles.editModeBtn} ${
          isEditMode ? styles.editModeBtnActive : ''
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
    </div>
  );
}

