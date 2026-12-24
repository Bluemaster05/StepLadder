/** One student's standing in one course. */
export interface StudentCardSummary {
  completedAssignments: number;
  totalAssignments: number;
  pointsEarned: number;
  totalPoints: number;
}

/** What student cards on a page need from its container. Progress loads when a card opens. */
export interface StudentCards {
  /** Undefined until it has loaded */
  summaryFor: (courseId: number, studentId: number) => StudentCardSummary | 'failed' | undefined;
  onOpen: (courseId: number, studentId: number) => void;
  gradesHref: (courseId: number, studentId: number) => string;
}
