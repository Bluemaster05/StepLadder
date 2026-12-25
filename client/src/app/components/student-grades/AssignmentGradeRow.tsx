'use client';

import { StepLineSkeletons } from './StepLineSkeletons';
import { AppLink } from '@/app/components/app-link';
import { StepSubmissionsOverview } from '@/app/components/grade-overview/StepSubmissionsOverview';
import { GradeOverrideControl, OverriddenTag, type SaveGradeOverride } from '@/app/components/grade-override';
import {
  DueDateOverrideControl,
  ExtendedDueTag,
  ExtraAttemptsTag,
  type SaveAttemptOverride,
  type SaveDueDateOverride,
} from '@/app/components/student-override';
import { StepStatusPill } from '@/app/components/assignment/StepCard';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import { formatStepNumber, type StepStatusDisplay } from '@/app/components/assignment/types';
import {
  assignmentGradeStatus,
  percentOf,
  type AssignmentGradeStatus,
  type StudentGradesRolePrefix,
  type StudentOverviewItem,
  type StudentAssignmentGradeItem,
  type StudentStepProgressItem,
} from './types';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import styles from './StudentGradesView.module.css';

export interface AssignmentGradeRowProps {
  assignment: StudentAssignmentGradeItem;
  student: StudentOverviewItem;
  isExpanded: boolean;
  onToggle: () => void;
  expandedStepIds: Set<string>;
  onToggleStep: (stepId: number) => void;
  /** Left out for people who can't manage overrides */
  onOverrideStepGrade?: (stepId: number, grade: number | null) => Promise<string | null>;
  onOverrideAssignmentGrade?: SaveGradeOverride;
  onOverrideStepAttempts?: (stepId: number, extraAttempts: number | null) => Promise<string | null>;
  onOverrideAssignmentDueDate?: SaveDueDateOverride;
  rolePrefix: StudentGradesRolePrefix;
  courseId: number;
  onBrowseFiles?: BrowseSubmissionFiles;
}

/** Completed, In progress and Not started as the shared status pill. */
export function gradeStatusPill(status: AssignmentGradeStatus): StepStatusDisplay {
  if (status === 'Completed') return { label: status, variant: 'done' };
  if (status === 'In progress') return { label: status, variant: 'active' };
  return { label: status, variant: 'plain' };
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={`${assignmentStyles.chevron} ${open ? assignmentStyles.chevronOpen : ''}`}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

function attemptsLabel(step: StudentStepProgressItem): string {
  const effectiveMax = step.attemptOverride?.effectiveMaxAttempts ?? step.maxAttempts;
  if (step.attemptsCount === 0) return effectiveMax ? `0 of ${effectiveMax} attempts` : 'No attempts';
  const max = effectiveMax ? ` of ${effectiveMax}` : '';
  return `${step.attemptsCount}${max} attempt${step.attemptsCount === 1 && !max ? '' : 's'}`;
}

interface StepGradeRowProps {
  step: StudentStepProgressItem;
  student: StudentOverviewItem;
  isExpanded: boolean;
  onToggle: () => void;
  onOverrideGrade?: SaveGradeOverride;
  onOverrideAttempts?: SaveAttemptOverride;
  rolePrefix: StudentGradesRolePrefix;
  courseId: number;
  assignmentId: number;
  onBrowseFiles?: BrowseSubmissionFiles;
}

function StepGradeRow({
  step,
  student,
  isExpanded,
  onToggle,
  onOverrideGrade,
  onOverrideAttempts,
  rolePrefix,
  courseId,
  assignmentId,
  onBrowseFiles,
}: StepGradeRowProps) {
  return (
    <div className={styles.step}>
      <button type="button" className={styles.stepButton} onClick={onToggle} aria-expanded={isExpanded}>
        <span className={styles.stepOrder}>{formatStepNumber(step.order)}</span>
        <span className={styles.stepName}>
          {step.title || `Step ${step.order}`}
          {step.attemptOverride && (
            <>
              {' '}
              <ExtraAttemptsTag extraAttempts={step.attemptOverride.extraAttempts} />
            </>
          )}
          {step.gradeOverride && (
            <>
              {' '}
              <OverriddenTag />
            </>
          )}
        </span>
        <span className={styles.stepRight}>
          <span className={styles.stepAttempts}>{attemptsLabel(step)}</span>
          <StepStatusPill status={gradeStatusPill(step.status)} />
          <span className={styles.stepScore}>
            {step.score}/{step.points}
          </span>
          <Chevron open={isExpanded} />
        </span>
      </button>
      {isExpanded && (
        <div className={styles.stepDetail}>
          <StepSubmissionsOverview
            step={step}
            student={student}
            rolePrefix={rolePrefix}
            courseId={courseId}
            assignmentId={assignmentId}
            onOverrideGrade={onOverrideGrade}
            onOverrideAttempts={onOverrideAttempts}
            onBrowseFiles={onBrowseFiles}
          />
        </div>
      )}
    </div>
  );
}

/** One assignment's score for the student; opens to show each step and its attempts. */
export function AssignmentGradeRow({
  assignment,
  student,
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
  onBrowseFiles,
}: AssignmentGradeRowProps) {
  const status = assignmentGradeStatus(assignment);
  const percent = percentOf(assignment.completedSteps, assignment.totalSteps) ?? 0;
  const meta =
    assignment.totalSteps > 0
      ? `${assignment.completedSteps} of ${assignment.totalSteps} steps complete`
      : 'No steps yet';

  return (
    <div className={`${assignmentStyles.stepCard} ${isExpanded ? assignmentStyles.stepCardExpanded : ''}`}>
      <button
        type="button"
        className={`${assignmentStyles.stepHeader} ${styles.headerButton}`}
        onClick={onToggle}
        aria-expanded={isExpanded}
      >
        <span className={assignmentStyles.stepHeading}>
          <span className={assignmentStyles.stepTitle}>{assignment.title}</span>
          <span className={`${assignmentStyles.stepMeta} ${styles.metaLine}`}>{meta}</span>
          {assignment.totalSteps > 0 && (
            <span className={styles.cardProgress} aria-hidden="true">
              <span className={styles.cardProgressFill} style={{ width: `${percent}%` }} />
            </span>
          )}
        </span>
        <span className={assignmentStyles.stepRight}>
          <StepStatusPill status={gradeStatusPill(status)} />
          {assignment.dueDateOverride && <ExtendedDueTag />}
          {assignment.gradeOverride && <OverriddenTag />}
          <span className={styles.score}>
            {assignment.pointsEarned}
            <span className={styles.scoreTotal}>/{assignment.totalPoints}</span>
          </span>
          <Chevron open={isExpanded} />
        </span>
      </button>

      {isExpanded && (
        <div className={styles.steps}>
          <div className={styles.assignmentGrade}>
            <GradeOverrideControl
              label="Assignment grade"
              points={assignment.totalPoints}
              grade={assignment.pointsEarned}
              isOverridden={assignment.gradeOverride !== null}
              originalGrade={assignment.gradeOverride?.originalGrade ?? null}
              onSave={onOverrideAssignmentGrade}
            />
            <DueDateOverrideControl
              baseDueDate={assignment.dueDate}
              dueDateOverride={assignment.dueDateOverride}
              onSave={onOverrideAssignmentDueDate}
            />
          </div>
          {assignment.isLoadingSteps ? (
            <StepLineSkeletons count={assignment.totalSteps} />
          ) : assignment.stepsFailed ? (
            <p className={styles.stepsNote} role="alert">
              Could not load the steps. Close and open this assignment to try again.
            </p>
          ) : assignment.steps.length === 0 ? (
            <p className={styles.stepsNote}>This assignment has no steps yet.</p>
          ) : (
            assignment.steps.map((step) => (
              <StepGradeRow
                key={step.id}
                step={step}
                student={student}
                isExpanded={expandedStepIds.has(`${assignment.id}_${step.id}`)}
                onToggle={() => onToggleStep(step.id)}
                onOverrideGrade={onOverrideStepGrade && ((grade) => onOverrideStepGrade(step.id, grade))}
                onOverrideAttempts={
                  onOverrideStepAttempts && ((extraAttempts) => onOverrideStepAttempts(step.id, extraAttempts))
                }
                rolePrefix={rolePrefix}
                courseId={courseId}
                assignmentId={assignment.id}
                onBrowseFiles={onBrowseFiles}
              />
            ))
          )}
          <div className={styles.stepsFooter}>
            <AppLink
              href={`/${rolePrefix}/courses/${courseId}/assignments/${assignment.id}`}
              className={styles.footerLink}
            >
              Open assignment →
            </AppLink>
          </div>
        </div>
      )}
    </div>
  );
}
