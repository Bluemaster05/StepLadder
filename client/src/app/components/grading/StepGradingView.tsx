"use client";

import type { CourseResponseDto } from "@/lib/api/courses.api";
import type { AssignmentResponseDto } from "@/lib/api/assignments.api";
import type { StepResponseDto } from "@/lib/api/steps.api";
import { assignmentCourseLabels } from "@/app/components/assignment/types";
import { GraderWorkspace, type GraderWorkspaceProps } from "@/app/components/assignment-grader/GraderWorkspace";
import { stepLabel } from "@/app/components/assignment-grader/graderDisplay";
import type { GraderQueue } from "@/app/components/assignment-grader/types";
import type { StudentCards } from "@/app/components/student-card";
import type { BrowseSubmissionFiles } from "@/app/components/zip-browser";

export type GradingRolePrefix = "teacher" | "ta";

export interface StepGradingViewProps {
  rolePrefix: GradingRolePrefix;
  courseId: number;
  assignmentId: number;
  course: CourseResponseDto | null;
  assignment: AssignmentResponseDto | null;
  step: StepResponseDto | null;
  /** The course, assignment and step haven't loaded yet */
  headerLoading: boolean;
  queue: GraderQueue;
  /** Link to this step's grading runs (autograded steps). */
  gradingRunsHref?: string;
  studentCards?: StudentCards;
  /** See GraderWorkspace */
  similarity?: GraderWorkspaceProps["similarity"];
  onBrowseFiles?: BrowseSubmissionFiles;
}

export function StepGradingView({
  rolePrefix,
  courseId,
  assignmentId,
  course,
  assignment,
  step,
  ...shared
}: StepGradingViewProps) {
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
      archived={Boolean(course?.archivedAt ?? assignment?.course?.archivedAt)}
      backLink={{
        href: `/${rolePrefix}/courses/${courseId}/assignments/${assignmentId}`,
        label: `Back to ${assignment?.title ?? "assignment"}`,
      }}
      isSingleStep
      hasManualSteps={!step || step.gradingType?.type === "CHECKOFF"}
    />
  );
}
