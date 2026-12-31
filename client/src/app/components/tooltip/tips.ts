/**
 * The explanations shown in tooltips, in one place so the same thing is always explained the
 * same way. Keep each to a sentence or two, and only say what the label doesn't.
 */
export const TIPS = {
  // Grading runs
  staffSubmission: 'Submitted by the course teacher or a TA.',
  olderGrader: "The step's grader file has been replaced since this run.",
  retryAfterCrash: 'Started automatically after the grading worker stopped during the previous run.',
  chooseCourseFirst: 'Select a course to filter by assignment',
  chooseAssignmentFirst: 'Select an assignment to filter by step',
  // COPY-AUDIT: claude-opus
  isolated: 'Student code ran in its own container, where it could not change the grade.',
  exitCode: '0 means the grader finished normally; any other value indicates an error.',
  graderReported: "Raw score returned by the grader. The final score is capped at the step's maximum points.",

  // Progress and grades
  keptGrade:
    'Each step keeps its highest or latest graded attempt, based on step settings. Teacher overrides on a step or assignment replace the earned score.',
  inProgress: 'Started but not complete. Includes submissions awaiting a grade.',
  averageScore:
    "Across all enrolled students, using each step's kept attempt and any teacher overrides. Students who haven't started count as 0.",
  needsGrading: 'Latest attempts without a grade, including runs currently being autograded and failed runs.',
  liveGrading: 'Excludes autograded steps and refreshes automatically.',
  exportGrades: 'Downloads a CSV of published assignments and steps only.',
  activeAssignments: 'All published assignments, including those past their due date.',

  // Storage
  ownedFiles: "Files in each person's courses and labs, including student submissions.",
  uploads: 'Files uploaded directly by each person.',
  frees: 'Disk space reclaimed by removing this image. Layers shared with other images are not counted.',
  dangling: 'Images left from earlier builds that no longer have a tag.',

  // Playground
  needsGraderZip: 'Upload a grader zip first',
  terminalLimit: (max: number) => `Up to ${max} terminals can be open at once`,
} as const;
