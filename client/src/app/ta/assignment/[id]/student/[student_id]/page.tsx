"use client";

import { useEffect, useState } from "react";
import { use } from "react";
import { getAssignmentById } from "@/lib/api/assignments.api";
import { getSteps, type StepResponseDto } from "@/lib/api/steps.api";
import { getSubmissions, checkoffSubmission, type SubmissionResponseDto } from "@/lib/api/submissions.api";
import DashboardHeader from "@/app/dashboard/header/header";
import styles from "./page.module.css";
import type { components } from "@/lib/api/client-settings/schema";

type AssignmentResponseDto = components["schemas"]["AssignmentResponseDto"];

export default function TaStudentProgressPage({
  params,
}: {
  params: Promise<{ id: string; student_id: string }>;
}) {
  const { id, student_id } = use(params);
  const assignmentId = Number(id);
  const studentId = Number(student_id);

  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [steps, setSteps] = useState<StepResponseDto[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionResponseDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Checkoff state per submission
  const [checkoffLoading, setCheckoffLoading] = useState<Record<number, boolean>>({});
  const [checkoffFeedback, setCheckoffFeedback] = useState<Record<number, string>>({});
  const [checkoffError, setCheckoffError] = useState<Record<number, string>>({});

  async function load() {
    const [assignmentRes, stepsRes, submissionsRes] = await Promise.all([
      getAssignmentById(assignmentId),
      getSteps(assignmentId),
      getSubmissions(),
    ]);

    if (!assignmentRes.success || !assignmentRes.data) {
      setError(assignmentRes.error?.message ?? "Assignment not found");
      setLoading(false);
      return;
    }

    setAssignment(assignmentRes.data);
    if (stepsRes.success && stepsRes.data) setSteps(stepsRes.data);
    if (submissionsRes.success && submissionsRes.data) {
      // Filter to submissions belonging to this student (by solution.user)
      const filtered = submissionsRes.data.filter((s) => s.solution.user === studentId);
      setSubmissions(filtered);
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, [assignmentId, studentId]);

  async function handleCheckoff(submissionId: number, approve: boolean) {
    setCheckoffLoading((prev) => ({ ...prev, [submissionId]: true }));
    setCheckoffError((prev) => ({ ...prev, [submissionId]: "" }));

    const res = await checkoffSubmission(submissionId, {
      approve,
      feedback_html: checkoffFeedback[submissionId] ?? "",
    });

    if (!res.success) {
      setCheckoffError((prev) => ({
        ...prev,
        [submissionId]: res.error?.message ?? "Checkoff failed",
      }));
    } else {
      // Refresh submissions after successful checkoff
      await load();
    }
    setCheckoffLoading((prev) => ({ ...prev, [submissionId]: false }));
  }

  // Group submissions by step (via solution.step)
  function submissionsForStep(step: StepResponseDto): SubmissionResponseDto[] {
    return submissions
      .filter((s) => s.solution.step === step.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  function stepIsComplete(step: StepResponseDto): boolean {
    const stepSubs = submissionsForStep(step);
    return stepSubs.some((s) => s.grade !== undefined && s.grade !== null);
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

  return (
    <div>
      <DashboardHeader />
      <main className={styles.container}>
        <a href={`/ta/assignment/${assignmentId}`} className={styles.back}>
          ← Back to Assignment
        </a>

        {/* Header */}
        <div className={styles.pageHeader}>
          <div>
            <h1 className={styles.title}>{assignment.title}</h1>
            <p className={styles.subtitle}>
              Student #{studentId} &nbsp;·&nbsp;
              <span className={styles.badge}>{assignment.stepProgressionMode ?? "FREE"}</span>
            </p>
          </div>
          {assignment.due_date && (
            <span className={styles.dueDate}>
              Due {new Date(assignment.due_date).toLocaleDateString()}
            </span>
          )}
        </div>

        {/* Steps */}
        <div className={styles.stepList}>
          {steps
            .slice()
            .sort((a, b) => a.order - b.order)
            .map((step) => {
              const stepSubs = submissionsForStep(step);
              const complete = stepIsComplete(step);
              const isManualCheckoff = step.completionCriterion === "MANUAL_CHECKOFF";

              return (
                <section
                  key={step.id}
                  className={`${styles.stepSection} ${complete ? styles.stepComplete : ""}`}
                >
                  {/* Step header */}
                  <div className={styles.stepHeader}>
                    <div className={styles.stepLeft}>
                      <span className={styles.stepNum}>{step.order}</span>
                      <div>
                        {step.step_html ? (
                          <span
                            className={styles.stepTitle}
                            dangerouslySetInnerHTML={{ __html: step.step_html }}
                          />
                        ) : (
                          <span className={styles.stepTitle}>Step {step.order}</span>
                        )}
                        <div className={styles.stepMeta}>
                          <span>{step.points} pts</span>
                          <span>{step.max_attempts} max attempts</span>
                          {step.completionCriterion && (
                            <span className={styles.criterion}>
                              {step.completionCriterion.replace(/_/g, " ")}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className={complete ? styles.badgeComplete : styles.badgePending}>
                      {complete ? "✓ Complete" : "Not Complete"}
                    </span>
                  </div>

                  {/* Submissions for this step */}
                  {stepSubs.length === 0 ? (
                    <p className={styles.noSubs}>No submissions yet.</p>
                  ) : (
                    <div className={styles.submissions}>
                      {stepSubs.map((sub) => {
                        const isGraded = sub.grade !== undefined && sub.grade !== null;
                        return (
                          <div key={sub.id} className={`${styles.subCard} ${isGraded ? styles.subGraded : ""}`}>
                            <div className={styles.subTop}>
                              <div className={styles.subInfo}>
                                <span className={styles.subId}>Submission #{sub.id}</span>
                                <span className={styles.subDate}>
                                  {new Date(sub.createdAt).toLocaleString()}
                                </span>
                              </div>
                              {isGraded && (
                                <div className={styles.gradeInfo}>
                                  <span className={styles.gradeLabel}>Grade:</span>
                                  <span className={styles.gradeValue}>{sub.grade} / {step.points}</span>
                                </div>
                              )}
                            </div>

                            {sub.feedbackHtml && (
                              <div
                                className={styles.feedback}
                                dangerouslySetInnerHTML={{ __html: sub.feedbackHtml }}
                              />
                            )}

                            {/* Manual checkoff controls */}
                            {isManualCheckoff && (
                              <div className={styles.checkoffPanel}>
                                <textarea
                                  className={styles.feedbackInput}
                                  placeholder="Optional feedback…"
                                  value={checkoffFeedback[sub.id] ?? ""}
                                  onChange={(e) =>
                                    setCheckoffFeedback((prev) => ({
                                      ...prev,
                                      [sub.id]: e.target.value,
                                    }))
                                  }
                                  rows={2}
                                />
                                {checkoffError[sub.id] && (
                                  <p className={styles.checkoffError}>{checkoffError[sub.id]}</p>
                                )}
                                <div className={styles.checkoffButtons}>
                                  <button
                                    type="button"
                                    className={styles.approveBtn}
                                    disabled={checkoffLoading[sub.id]}
                                    onClick={() => void handleCheckoff(sub.id, true)}
                                  >
                                    {checkoffLoading[sub.id] ? "Saving…" : isGraded ? "Re-approve" : "✓ Approve"}
                                  </button>
                                  {isGraded && (
                                    <button
                                      type="button"
                                      className={styles.unapproveBtn}
                                      disabled={checkoffLoading[sub.id]}
                                      onClick={() => void handleCheckoff(sub.id, false)}
                                    >
                                      Un-approve
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
        </div>
      </main>
    </div>
  );
}
