## Progress

_Last updated: 2026-09-30 (commit `a514dda` on `main`)_

### Stats

#### Repo Stats
- Lines of code added since Milestone 1: 25,266
- Lines of code removed since Milestone 1: 7,428
- Total lines of code added (whole project): 82,332
- Total lines of code removed (whole project): 28,272
- 34 commits on main since Milestone 1 (86 commits on main total).
- 96 commits to all branches.

#### Hours Stats

- LG TODO hours programming (Tracked with wakatime.) (Programming time in editor only)


### Changelog / Work Completed.

- Added grading workflows: teacher/TA step grading routes and views, inline grade/checkoff actions, and assignment-level grade navigation. (Frontend)
- Added a teacher students page with an add-students modal and TA role toggling. (Frontend)
- Added publish/unpublish controls for courses and assignments, with a confirmation modal before publishing. (Frontend)
- Redesigned the landing page and login/register/create-account flows, with animated canvas backgrounds and header variants. (Frontend)
- Submissions now count attempts on creation and reject new submissions while a prior one is still ungraded, with e2e test coverage. (Backend)
- Changed large content columns to text to fix a 500 error on large input. (Backend)
- Added server-side validation pipes for student uploads and grading files. (Backend)
- Fixed rich text editor browser warnings. (Frontend)
- Refactored all frontend views to the Container / Presenter pattern: route pages own role-specific data loading and mutations, and feature folders (`assignment`, `dashboard`, `grading`, `students`) hold typed presentational components. (Frontend)
- Added reusable hooks for assignment steps, submissions, step editing, and grading state. (Frontend)
- Added frontend architecture and hooks documentation. (Docs)
- Teachers, TAs, and platform admins can now view locked assignment steps; students stay restricted. (Backend and Frontend)
- Added a no-submission step completion flow (`POST /api/steps/{id}/complete`) with a Continue action for students. (Backend and Frontend)
- Added step attempt history: attempts made, submission status, latest grade, and a past submission modal with instructor feedback. (Backend and Frontend)
- Grading view defaults to the "Needs Grading" tab. (Frontend)
- Moved the theme init script into a `ThemeScript` component, fixing an error on page reload. (Frontend)
- Built the submissions module with a Docker-based autograding worker using a BullMQ/Redis queue. (Backend)
- Audited the grading workflow and fixed bugs: steps are marked complete after autograding, students can't get locked out of a step when queuing fails, and Docker runner cleanup, timeouts, and log limits were fixed. (Backend)
- Added live autograding status on assignment and grading views, and staff can re-run failed grading jobs. (Backend and Frontend)
- Made the grading queue more resilient: per-environment Redis prefixes, skipping stale jobs, and recovering orphaned submissions on startup. (Backend)
- Moved the grading worker into its own process so a grading crash can't take down the API, and moved uploads to a configurable `STORAGE_DIR`. (Backend)
- Grading status polling keeps working through network errors and resumes when the browser comes back online. (Frontend)
- Removed the student "Run Test" submission flow. (Frontend)
- Every autograder run is now saved as a `GradingRun` record with its timing, exit code, score, feedback, and stdout/stderr. (Backend)
- Added a grading-runs API for teachers and TAs: filtered and paginated run lists, summaries, queue health, run details with logs, downloads, and bulk re-runs of failed submissions. (Backend)
- Added grading runs dashboards for teachers and TAs (all courses and per assignment), plus a run detail page with a timeline, logs, sandboxed feedback preview, re-run, and downloads. (Frontend)
