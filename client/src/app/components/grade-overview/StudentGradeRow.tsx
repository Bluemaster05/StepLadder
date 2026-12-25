'use client';

import { StepCardSkeletons } from '@/app/components/assignment/AssignmentSkeletons';
import { StepStatusPill } from '@/app/components/assignment/StepCard';
import { GradeOverrideControl, OverriddenTag, type SaveGradeOverride } from '@/app/components/grade-override';
import {
  DueDateOverrideControl,
  ExtendedDueTag,
  type SaveDueDateOverride,
} from '@/app/components/student-override';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import { OverviewStepRow, toStatusDisplay } from './OverviewStepRow';
import { studentProgressStatus } from './types';
import type {
  GradeOverviewRolePrefix,
  StudentOverviewItem,
} from './types';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import legacyStyles from './GradeOverviewView.module.css';
import styles from './ProgressOverview.module.css';

export interface StudentGradeRowProps {
  student: StudentOverviewItem;
  /** The assignment's class due date, or null if none is set */
  baseDueDate?: string | null;
  isExpanded: boolean;
  onToggle: () => void;
  expandedStepIds: Set<string>;
  onToggleStep: (stepId: number) => void;
  /** Left out for people who can't manage overrides */
  onOverrideStepGrade?: (stepId: number, grade: number | null) => Promise<string | null>;
  onOverrideAssignmentGrade?: SaveGradeOverride;
  onOverrideStepAttempts?: (stepId: number, extraAttempts: number | null) => Promise<string | null>;
  onOverrideAssignmentDueDate?: SaveDueDateOverride;
  rolePrefix: GradeOverviewRolePrefix;
  courseId: number;
  assignmentId: number;
  onBrowseFiles?: BrowseSubmissionFiles;
}

function initialsFor(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function StudentGradeRow({
  student,
  baseDueDate = null,
  isExpanded,
  onToggle,
  expandedStepIds,
  onToggleStep,
  onOverrideStepGrade,
  onOverrideAssignmentGrade,
  onOverrideStepAttempts,
  onOverrideAssignmentDueDate,
  rolePrefix,
  courseId,
  assignmentId,
  onBrowseFiles,
}: StudentGradeRowProps) {
  return (
    <div className={`${assignmentStyles.stepCard} ${isExpanded ? assignmentStyles.stepCardExpanded : ''}`}>
      <button
        type="button"
        className={`${styles.rowButton} ${assignmentStyles.stepHeader}`}
        onClick={onToggle}
        aria-expanded={isExpanded}
      >
        <span className={styles.avatar} aria-hidden="true">
          {initialsFor(student.name)}
        </span>
        <span className={`${assignmentStyles.stepHeading} ${styles.studentHeading}`}>
          <span className={assignmentStyles.stepTitle}>{student.name}</span>
          <span className={assignmentStyles.stepMeta}>{student.email}</span>
        </span>
        <span className={`${assignmentStyles.stepRight} ${styles.studentRight}`}>
          <span className={styles.progress}>
            <span
              className={`${assignmentStyles.progressBar} ${styles.progressBar}`}
              role="progressbar"
              aria-valuenow={student.progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${student.name} progress`}
            >
              <span className={assignmentStyles.progressDone} style={{ width: `${student.progressPercent}%` }} />
            </span>
            <span className={styles.progressText}>
              {student.completedSteps}/{student.totalSteps} steps
            </span>
          </span>
          <StepStatusPill status={toStatusDisplay(studentProgressStatus(student))} />
          {student.dueDateOverride && <ExtendedDueTag />}
          {student.gradeOverride && <OverriddenTag />}
          <span className={styles.points}>
            {student.pointsEarned}/{student.totalPoints}
          </span>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`${assignmentStyles.chevron} ${isExpanded ? assignmentStyles.chevronOpen : ''}`}
            aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </span>
      </button>

      {isExpanded && (
        <div className={`${styles.expanded} ${legacyStyles.redesignedSteps}`}>
          <GradeOverrideControl
            label="Assignment grade"
            points={student.totalPoints}
            grade={student.pointsEarned}
            isOverridden={student.gradeOverride !== null}
            originalGrade={student.gradeOverride?.originalGrade ?? null}
            onSave={onOverrideAssignmentGrade}
          />
          <DueDateOverrideControl
            baseDueDate={baseDueDate}
            dueDateOverride={student.dueDateOverride}
            onSave={onOverrideAssignmentDueDate}
          />
          {student.isLoadingSteps ? (
            <StepCardSkeletons label="Loading steps..." count={Math.max(1, student.totalSteps)} />
          ) : student.stepsFailed ? (
            <p className={styles.expandedNote} role="alert">
              Could not load steps. Close and reopen this student to try again.
            </p>
          ) : !student.steps || student.steps.length === 0 ? (
            <p className={styles.expandedNote}>No steps found for this assignment.</p>
          ) : (
            student.steps.map((step) => (
              <OverviewStepRow
                key={step.id}
                step={step}
                student={student}
                isExpanded={expandedStepIds.has(`${student.id}_${step.id}`)}
                onToggle={() => onToggleStep(step.id)}
                onOverrideGrade={onOverrideStepGrade && ((grade) => onOverrideStepGrade(step.id, grade))}
                onOverrideAttempts={
                  onOverrideStepAttempts && ((extraAttempts) => onOverrideStepAttempts(step.id, extraAttempts))
                }
                rolePrefix={rolePrefix}
                courseId={courseId}
                assignmentId={assignmentId}
                onBrowseFiles={onBrowseFiles}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}
