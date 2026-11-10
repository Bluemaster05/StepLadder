"use client";

import { useState } from "react";
import type { CourseResponseDto } from "@/lib/api/courses.api";
import type { AssignmentResponseDto } from "@/lib/api/assignments.api";
import type { StepResponseDto } from "@/lib/api/steps.api";
import { assignmentCourseLabels } from "@/app/components/assignment/types";
import { GraderWorkspace } from "@/app/components/assignment-grader/GraderWorkspace";
import type { GraderSortOption } from "@/app/components/assignment-grader/graderDisplay";
import { stepLabel } from "@/app/components/assignment-grader/graderDisplay";
import type { StepSubmissionItem } from "@/app/components/assignment-grader/types";
import type { GradingTimeline } from "@/app/components/grading-status";
import type {
  GradeDraft,
  GradingFilterTab,
  GradingRolePrefix,
  StudentInfo,
  StudentSubmissionGroup,
} from "./types";

export interface StepGradingViewProps {
  rolePrefix: GradingRolePrefix;
  courseId: number;
  assignmentId: number;
  course: CourseResponseDto | null;
  assignment: AssignmentResponseDto | null;
  step: StepResponseDto | null;
  loading: boolean;
  studentGroups: StudentSubmissionGroup[];
  studentMap?: Map<number, StudentInfo>;
  gradeDrafts: Record<number, GradeDraft>;
  savingSubIds: Set<number>;
  saveSuccessIds: Set<number>;
  saveErrors: Record<number, string>;
  /** Live grading status of submissions being autograded, keyed by submission id. */
  gradingTimelines: Record<number, GradingTimeline>;
  gradingClockOffsetMs: number;
  regradingSubIds: Set<number>;
  regradeErrors: Record<number, string>;
  onDraftChange: (subId: number, field: "grade" | "feedback", value: string) => void;
  onSaveGrade: (subId: number) => void;
  onRegrade: (subId: number) => void;
  /** Link to this step's grading runs (autograded steps). */
  gradingRunsHref?: string;
}

const NO_STUDENTS = new Map<number, StudentInfo>();

export function StepGradingView({
  rolePrefix,
  courseId,
  assignmentId,
  course,
  assignment,
  step,
  studentGroups,
  studentMap = NO_STUDENTS,
  ...shared
}: StepGradingViewProps) {
  const [filterTab, setFilterTab] = useState<GradingFilterTab>("needs-grading");
  const [sortBy, setSortBy] = useState<GraderSortOption>("recent");

  const items: StepSubmissionItem[] = step
    ? studentGroups.map((group) => ({ ...group, id: `${step.id}_${group.studentUserId}`, stepId: step.id, step }))
    : [];

  const { label, title } = assignmentCourseLabels(assignment);
  const meta = [assignment?.title, step && stepLabel(step), step && `${step.points ?? 0} points`]
    .filter(Boolean)
    .join(" · ");

  return (
    <GraderWorkspace
      {...shared}
      courseLabel={label}
      courseTitle={title || course?.title || ""}
      meta={meta}
      courseTeacherId={course?.teacher_id}
      steps={step ? [step] : []}
      submissionItems={items}
      studentMap={studentMap}
      filterTab={filterTab}
      onFilterTabChange={setFilterTab}
      sortBy={sortBy}
      onSortByChange={setSortBy}
      backLink={{
        href: `/${rolePrefix}/courses/${courseId}/assignments/${assignmentId}`,
        label: `Back to ${assignment?.title ?? "assignment"}`,
      }}
      isSingleStep
    />
  );
}
