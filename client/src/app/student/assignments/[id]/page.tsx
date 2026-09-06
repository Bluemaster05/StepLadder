"use client";

import { useEffect, useState } from "react";
import { use } from "react";
import { getAssignmentById } from "@/lib/api/assignments.api";
import { getSteps, getStepProgress, type StepResponseDto, type StepProgressInfoDto } from "@/lib/api/steps.api";
import DashboardHeader from "@/app/dashboard/header/header";
import styles from "./page.module.css";
import type { components } from "@/lib/api/client-settings/schema";

type AssignmentResponseDto = components["schemas"]["AssignmentResponseDto"];

export default function StudentAssignmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const assignmentId = Number(id);

  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [steps, setSteps] = useState<StepResponseDto[]>([]);
  const [progress, setProgress] = useState<StepProgressInfoDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const [assignmentRes, stepsRes, progressRes] = await Promise.all([
        getAssignmentById(assignmentId),
        getSteps(assignmentId),
        getStepProgress(assignmentId),
      ]);

      if (!assignmentRes.success || !assignmentRes.data) {
        setError(assignmentRes.error?.message ?? "Assignment not found");
        setLoading(false);
        return;
      }

      setAssignment(assignmentRes.data);
      if (stepsRes.success && stepsRes.data) setSteps(stepsRes.data);
      if (progressRes.success && progressRes.data) setProgress(progressRes.data);
      setLoading(false);
    }
    void load();
  }, [assignmentId]);

  function getStepStatus(step: StepResponseDto): "complete" | "active" | "locked" | "available" {
    if (!progress) return "available";
    const entry = progress.steps.find((s) => s.stepId === step.id);
    if (!entry) return "available";
    if (entry.isComplete) return "complete";
    if (!entry.isUnlocked) return "locked";
    const activeEntry = progress.steps[progress.currentStepIndex];
    if (activeEntry && activeEntry.stepId === step.id) return "active";
    return "available";
  }

  if (loading) {
    return (
      <div>
        <DashboardHeader />
        <main className={styles.container}>
          <p className={styles.muted}>Loading…</p>
        </main>
      </div>
    );
  }

  if (error || !assignment) {
    return (
      <div>
        <DashboardHeader />
        <main className={styles.container}>
          <p className={styles.error}>{error || "Assignment not found"}</p>
        </main>
      </div>
    );
  }

  const isSequential = assignment.stepProgressionMode === "SEQUENTIAL";

  return (
    <div>
      <DashboardHeader />
      <main className={styles.container}>
        {/* Back link */}
        <a href="/student/assignments" className={styles.back}>← All Assignments</a>

        {/* Assignment header */}
        <div className={styles.assignmentHeader}>
          <div>
            <h1 className={styles.title}>{assignment.title}</h1>
            <div className={styles.meta}>
              {assignment.due_date && (
                <span>Due {new Date(assignment.due_date).toLocaleDateString()}</span>
              )}
              <span className={styles.badge}>{assignment.stepProgressionMode ?? "FREE"}</span>
            </div>
          </div>

          {/* Progress summary */}
          {progress && (
            <div className={styles.progressBox}>
              <div className={styles.progressHeader}>
                <span className={styles.progressLabel}>
                  {progress.isComplete ? "All done! 🎉" : `Step ${Math.min(progress.currentStepIndex + 1, progress.totalSteps)} of ${progress.totalSteps}`}
                </span>
                <span className={styles.progressPercent}>{Math.round(progress.progressPercent)}%</span>
              </div>
              <div className={styles.progressBar}>
                <div
                  className={styles.progressFill}
                  style={{ width: `${progress.progressPercent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Steps */}
        <h2 className={styles.sectionTitle}>Steps</h2>
        {steps.length === 0 && <p className={styles.muted}>No steps have been added to this assignment yet.</p>}
        <ol className={styles.stepList}>
          {steps
            .slice()
            .sort((a, b) => a.order - b.order)
            .map((step) => {
              const status = getStepStatus(step);
              const isLocked = isSequential && status === "locked";
              return (
                <li key={step.id} className={`${styles.stepCard} ${styles[status]}`}>
                  <div className={styles.stepNum}>{step.order}</div>
                  <div className={styles.stepBody}>
                    <div className={styles.stepTop}>
                      <span className={styles.stepTitle}>
                        {step.step_html
                          ? <span dangerouslySetInnerHTML={{ __html: step.step_html }} />
                          : `Step ${step.order}`}
                      </span>
                      <span className={`${styles.statusBadge} ${styles[`badge_${status}`]}`}>
                        {status === "complete" && "✓ Complete"}
                        {status === "active" && "▶ In Progress"}
                        {status === "locked" && "🔒 Locked"}
                        {status === "available" && "– Not Started"}
                      </span>
                    </div>
                    <div className={styles.stepMeta}>
                      <span>{step.points} pts</span>
                      <span>{step.max_attempts} attempts</span>
                      {step.completionCriterion && (
                        <span className={styles.criterion}>{step.completionCriterion.replace(/_/g, " ")}</span>
                      )}
                    </div>
                    {isLocked && (
                      <p className={styles.lockedNote}>Complete the previous step to unlock this one.</p>
                    )}
                  </div>
                </li>
              );
            })}
        </ol>
      </main>
    </div>
  );
}
