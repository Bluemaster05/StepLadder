'use client';

import EditIcon from '@mui/icons-material/Edit';
import EditOffIcon from '@mui/icons-material/EditOff';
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
        aria-label={isEditMode ? 'Exit edit mode' : 'Edit mode'}
        title={
          isEditMode
            ? 'Exit edit mode'
            : 'Enable edit mode to view and edit all steps'
        }
      >
        {isEditMode ? (
          <EditOffIcon sx={{ fontSize: 18 }} />
        ) : (
          <EditIcon sx={{ fontSize: 18 }} />
        )}
      </button>
    </div>
  );
}

