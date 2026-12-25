'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { getAssignmentById, AssignmentResponseDto } from '@/lib/api/assignments.api';
import type { GradeOverrideDto } from '@/lib/api/grade-overrides.api';
import type { DueDateOverrideDto } from '@/lib/api/student-overrides.api';
import { getSteps, getStepProgress, StepProgressInfoDto } from '@/lib/api/steps.api';
import {
  isStepLocked,
  stepProgressFields,
  type StepDisplayItem,
} from '@/app/components/assignment/types';
import { isTemporaryFailure } from '@/lib/api/errorMessage';
import { loadErrorMessage } from '@/lib/api/required';
import { useErrorSnackbar } from './useErrorSnackbar';

interface LoadedAssignmentSteps {
  /** Null when it couldn't be read, which leaves what is on screen as it was */
  assignment: AssignmentResponseDto | null;
  steps: StepDisplayItem[] | null;
  /** Why the steps couldn't be read */
  error: string | null;
  gradeOverride: GradeOverrideDto | null;
  dueDateOverride: DueDateOverrideDto | null;
}

async function loadAssignmentSteps(assignmentId: number): Promise<LoadedAssignmentSteps> {
  const [assignRes, stepsRes, progressRes] = await Promise.all([
    getAssignmentById(assignmentId),
    getSteps(assignmentId),
    getStepProgress(assignmentId).catch(() => null),
  ]);

  const assignment = assignRes.success && assignRes.data ? assignRes.data : null;
  const progData: StepProgressInfoDto | null = progressRes?.success ? progressRes.data : null;
  if (!stepsRes.success) {
    return { assignment, steps: null, gradeOverride: null, dueDateOverride: null, error: stepsRes.error.message };
  }
  if (!assignRes.success) {
    return { assignment, steps: null, gradeOverride: null, dueDateOverride: null, error: assignRes.error.message };
  }
  // Refused progress just isn't shown, but after an outage finished steps would look undone
  if (progressRes && !progressRes.success && isTemporaryFailure(progressRes.error.code)) {
    return { assignment, steps: null, gradeOverride: null, dueDateOverride: null, error: progressRes.error.message };
  }

  const isSequential = assignRes.data?.stepProgressionMode === 'SEQUENTIAL';
  const sorted = [...stepsRes.data].sort((a, b) => a.order - b.order);
  const steps = sorted.map((step, idx): StepDisplayItem => {
    const progEntry = progData?.steps?.find((s) => s.stepId === step.id);
    return {
      ...step,
      isComplete: progEntry?.isComplete ?? false,
      // In FREE mode, all steps are unlocked. In SEQUENTIAL mode, use isUnlocked or first step.
      isUnlocked: isSequential ? progEntry?.isUnlocked ?? idx === 0 : true,
      ...stepProgressFields(progEntry),
    };
  });
  return {
    assignment,
    steps,
    gradeOverride: progData?.gradeOverride ?? null,
    dueDateOverride: progData?.dueDateOverride ?? null,
    error: null,
  };
}

/**
 * Loads an assignment with its steps and step progress, and tracks which steps are expanded.
 * Shared by the teacher, TA and student assignment pages.
 */
export function useAssignmentSteps(assignmentId: number) {
  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [steps, setSteps] = useState<StepDisplayItem[]>([]);
  // The signed-in student's own, when the teacher replaced their assignment grade
  const [gradeOverride, setGradeOverride] = useState<GradeOverrideDto | null>(null);
  // The signed-in student's own, when the teacher set a custom due date
  const [dueDateOverride, setDueDateOverride] = useState<DueDateOverrideDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Expanded steps tracking
  const [expandedStepIds, setExpandedStepIds] = useState<Set<number>>(new Set());

  // Counts loads, so only the newest one may change what is on screen
  const latestLoad = useRef(0);

  const applyLoaded = useCallback((loaded: LoadedAssignmentSteps) => {
    if (loaded.assignment) setAssignment(loaded.assignment);
    setError(loaded.error);
    if (!loaded.steps) return;
    setSteps(loaded.steps);
    setGradeOverride(loaded.gradeOverride);
    setDueDateOverride(loaded.dueDateOverride);

    // Auto-expand the first unlocked, incomplete step (or Step 1)
    const initialActive =
      loaded.steps.find((s) => s.isUnlocked && !s.isComplete) ?? loaded.steps[0];
    if (initialActive) {
      setExpandedStepIds(new Set([initialActive.id]));
    }
  }, []);

  const load = useCallback(() => {
    const thisLoad = ++latestLoad.current;
    const isLatest = () => latestLoad.current === thisLoad;
    return loadAssignmentSteps(assignmentId)
      .then((loaded) => {
        if (isLatest()) applyLoaded(loaded);
      })
      .catch((err: unknown) => {
        if (isLatest()) setError(loadErrorMessage(err));
      })
      .finally(() => {
        if (isLatest()) setLoading(false);
      });
  }, [assignmentId, applyLoaded]);

  const reload = useCallback(() => {
    setLoading(true);
    return load();
  }, [load]);

  useEffect(() => {
    void load();
    return () => {
      latestLoad.current += 1;
    };
  }, [load]);

  /**
   * Expand or collapse a step. Locked steps can't be toggled for students (unless allowLocked is true or in edit mode).
   * `onCollapse` runs when a step is collapsed, so the teacher page can close its edit form.
   */
  const toggleStep = (
    step: StepDisplayItem,
    allowLockedOrEditMode = false,
    onCollapse?: (stepId: number) => void
  ) => {
    if (!allowLockedOrEditMode && isStepLocked(assignment, step, false, steps)) return;

    setExpandedStepIds((prev) => {
      const next = new Set(prev);
      if (next.has(step.id)) {
        next.delete(step.id);
        onCollapse?.(step.id);
      } else {
        next.add(step.id);
      }
      return next;
    });
  };

  const expandStep = useCallback((stepId: number) => {
    setExpandedStepIds((prev) => new Set([...prev, stepId]));
  }, []);

  const expandOnlyStep = useCallback((stepId: number) => {
    setExpandedStepIds(new Set([stepId]));
  }, []);

  const expandAllSteps = useCallback((stepIds?: number[]) => {
    if (stepIds) {
      setExpandedStepIds(new Set(stepIds));
    } else {
      setExpandedStepIds(new Set(steps.map((s) => s.id)));
    }
  }, [steps]);

  // A failed reload keeps the steps from before on screen
  const hasSteps = steps.length > 0;
  useErrorSnackbar('assignment-steps', hasSteps ? error : null);

  return {
    assignment,
    setAssignment,
    steps,
    setSteps,
    gradeOverride,
    dueDateOverride,
    loading,
    loadError: hasSteps ? null : error,
    expandedStepIds,
    toggleStep,
    expandStep,
    expandOnlyStep,
    expandAllSteps,
    reload,
  };
}
