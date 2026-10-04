'use client';

import { useEffect, useState, useCallback } from 'react';
import { getAssignmentById, AssignmentResponseDto } from '@/lib/api/assignments.api';
import { getSteps, getStepProgress, StepProgressInfoDto } from '@/lib/api/steps.api';
import {
  isStepLocked,
  stepProgressFields,
  type StepDisplayItem,
} from '@/app/components/assignment/types';

/**
 * Loads an assignment with its steps and step progress, and tracks which steps are expanded.
 * Shared by the teacher, TA and student assignment pages.
 */
export function useAssignmentSteps(assignmentId: number) {
  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [steps, setSteps] = useState<StepDisplayItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Expanded steps tracking
  const [expandedStepIds, setExpandedStepIds] = useState<Set<number>>(new Set());

  const loadAssignmentData = useCallback(async () => {
    try {
      setLoading(true);

      const [assignRes, stepsRes, progressRes] = await Promise.all([
        getAssignmentById(assignmentId),
        getSteps(assignmentId),
        getStepProgress(assignmentId).catch(() => ({ success: false, data: null })),
      ]);

      if (assignRes.success && assignRes.data) {
        setAssignment(assignRes.data);
      }

      let progData: StepProgressInfoDto | null = null;
      if (progressRes.success && progressRes.data) {
        progData = progressRes.data;
      }

      if (stepsRes.success && stepsRes.data) {
        const sorted = [...stepsRes.data].sort((a, b) => a.order - b.order);
        const mappedSteps: StepDisplayItem[] = sorted.map((step, idx) => {
          const progEntry = progData?.steps?.find((s) => s.stepId === step.id);
          const isSequential = assignRes.data?.stepProgressionMode === 'SEQUENTIAL';

          // In FREE mode, all steps are unlocked. In SEQUENTIAL mode, use isUnlocked or first step.
          const isUnlocked = isSequential
            ? progEntry?.isUnlocked ?? idx === 0
            : true;
          const isComplete = progEntry?.isComplete ?? false;

          return {
            ...step,
            isComplete,
            isUnlocked,
            ...stepProgressFields(progEntry),
          };
        });

        setSteps(mappedSteps);

        // Auto-expand the first unlocked, incomplete step (or Step 1)
        const initialActive =
          mappedSteps.find((s) => s.isUnlocked && !s.isComplete) ?? mappedSteps[0];
        if (initialActive) {
          setExpandedStepIds(new Set([initialActive.id]));
        }
      }
    } catch (err: unknown) {
      console.error('Failed to load assignment steps:', err);
    } finally {
      setLoading(false);
    }
  }, [assignmentId]);

  useEffect(() => {
    loadAssignmentData();
  }, [loadAssignmentData]);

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

  return {
    assignment,
    setAssignment,
    steps,
    setSteps,
    loading,
    expandedStepIds,
    toggleStep,
    expandStep,
    expandOnlyStep,
    expandAllSteps,
    reload: loadAssignmentData,
  };
}
