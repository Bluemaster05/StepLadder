# New Views

#### Grading Playground
Teachers build and test graders here without making an assignment first. Each lab starts from the app default config or an existing grader config. This replaced the planned desktop app (Dakota's advice to keep it on the web).
![Grading Playground](img/playground.png)

#### Lab - Config Tab
Change any config setting (image, limits, internet access, command, grader zip) and run again right away. No step or saved config needed.
![Lab Config](img/labConfig.png)

#### Lab - Runner Tab
Run the grader against several sample submissions at once. Samples can be uploaded, typed in, downloaded, or replaced. Output streams in live while it runs.
![Lab Runner](img/labRunner.png)

#### Lab - Shell Tab
Open a real terminal in the grading container. It steps through setup, build, workspace, and run so you can poke around at each stage. Platform admins can turn shells off.
![Lab Shell](img/labShell.png)

#### Playground Run Detail
Result, score, exit code, and the feedback preview the student would see. Workspace checkpoints show the files before and after the grader ran.
![Playground Run Detail](img/labRun.png)

#### Save to Step
Save a lab's config and grader to a new or existing step. Pick the course, assignment, and step. It warns if the step's current grader zip will be replaced.
![Save to Step](img/saveToStep.png)

#### Coding Agents
Teachers can let their own AI coding agents (Claude Code, Copilot, Cursor, etc.) use the playground over MCP. Make API tokens, copy setup instructions, and download a starter kit. Agent calls show up in the lab while they happen.
![Coding Agents](img/agents.png)

#### Storage
Platform admins see how much disk the platform uses: the storage volume, Docker's disk, the database, uploads, and cached grader images. Admins can remove images and prune dangling images and build cache from here.
![Storage](img/storage.png)

#### Storage - Per User
What one person's uploads, runs, and owned files take up. Teachers see their own here, and admins can open anyone's.
![Storage Per User](img/storageUser.png)

#### All Students
Every student across all your courses in one list. Filter by course, and rows expand in place to show details.
![All Students](img/allStudents.png)

#### Edit Course
Edit a course's details. Archiving lives here now.
![Edit Course](img/editCourseModal.png)

#### Archive Course
Asks before archiving and says what it does. Nothing gets deleted and it can be unarchived any time.
![Archive Course](img/archiveCourseModal.png)

#### Archived Courses
Every course you've archived. Unarchive from here.
![Archived Courses](img/archivedCourses.png)

#### Can't Reach StepLadder
Takes over the app when the API is down instead of showing broken pages.
![Can't Reach StepLadder](img/apiDown.png)


# Edited Views

The landing page, dashboards, app shell, course pages, and assignment pages all got another design pass this milestone.

#### Landing Page
New copy about multi-step labs and Docker autograding. Updated hero and workspace preview.
![Landing Page](img/landing.png)

#### Sidebar
Grouped into collapsible sections. Added icons for Logs, Users, and Jobs, and links to the Playground and Storage. Archived courses shows up under My courses once a course is archived. The StepLadder logo is animated.
![Sidebar](img/sidebar.png)

#### Teacher Dashboard
Simpler summaries with clearer status indicators.
![Teacher Dashboard](img/teacherDashboard.png)

#### Student Dashboard
Simpler summaries. Overdue assignments get a badge.
![Student Dashboard](img/studentDashboard.png)

#### Platform Admin Dashboard
Restyled to match the new dashboards.
![Platform Admin Dashboard](img/adminDashboard.png)

#### Course Page
Refreshed layout with clearer progress and status. Archived courses show a badge and notice.
![Course Page](img/course.png)

#### Course Students Page
Redesigned roster. Clicking a member opens their details with role and remove actions.
![Course Students Page](img/students.png)

#### Student Grade Overview
Redesigned. Shows step titles now.
![Student Grade Overview](img/studentGrades.png)

#### Assignment View
Refreshed step cards, rail, and resources.
![Assignment View](img/assignment.png)

#### Student Assignment View
Redesigned submission area. Past attempts open inline with a pager instead of a modal, showing what was submitted, the grade, feedback, and grading timeline. Students can jump straight to their next step.
![Student Assignment View](img/studentAssignment.png)

#### Grader Config Form
Configs can allow Docker inside grading runs (Sysbox), with a disk cap and image limits. The option only shows when the server has `GRADER_DOCKER_ENABLED` turned on, so it isn't in this screenshot.
![Grader Config Form](img/graderConfigForm.png)

#### Grader Configs - Platform Limits
New platform switches for playground shells, max shell sessions, and coding agent access.
![Grader Configs](img/graderConfigs.png)

#### Step Editor
New steps default to no submission instead of code upload.
![Step Editor](img/stepEditor.png)


# Old Views (Milestone 3)

Milestone 2's views are in [../milestone2/frontend-imgs.md](../milestone2/frontend-imgs.md) and milestone 1's are in [../milestone1/frontend-imgs.md](../milestone1/frontend-imgs.md).

## New Views (Milestone 3)

#### Course Grader
Grade every assignment in a course from one page. Filter by assignment and step, sort, and grade inline. Teachers and TAs both get it.
![Course Grader](../milestone3/img/courseGrader.png)

#### All Courses Grader
Teachers can grade across every course at once. Opened from the dashboard's Requires grading card.
![All Courses Grader](../milestone3/img/allGrader.png)

#### Assignments Page
Every assignment across all your courses in one list. Search and filter by course or status.
![Assignments Page](../milestone3/img/assignments.png)

#### Platform Admin Dashboard
Real dashboard for platform admins now (it was blank last milestone). Users by role, grading worker health, weekly grading runs, failing steps, recent errors, jobs, and platform settings.
![Platform Admin Dashboard](../milestone3/img/adminDashboard.png)

#### Submission Page
Staff page for one submission. Shows the result, what was submitted, the feedback the student sees, and every grading run for it. Grading runs link here.
![Submission Page](../milestone3/img/submission.png)

#### Grader Config View
Configs now open on a read-only page first. Edit, Duplicate, and Export JSON from here.
![Grader Config View](../milestone3/img/graderConfigView.png)

#### Grader Image Picker
Searchable list of approved grader images instead of a dropdown. Node.js 20 and 24, Python 3.12, Java 21, .NET 10, C/C++, and Ubuntu.
![Grader Image Picker](../milestone3/img/graderConfigImage.png)

#### Step Editor
Steps are created and edited in a tabbed modal. Tabs can be done in any order. Steps can be saved as drafts and publish once every part is filled in. Clicking off the modal doesn't lose changes.
![Step Editor](../milestone3/img/stepEditor.png)

#### Step Editor - Grading Notes
Staff-only notes on how to grade a step. Rich text, HTML, or plain text.
![Step Editor Grading Notes](../milestone3/img/stepEditorNotes.png)

#### Step Editor - Files and Links
Attach files, photos, and links to a step.
![Step Editor Files and Links](../milestone3/img/stepEditorFiles.png)

#### Grading Notes
Teachers and TAs see a step's grading notes on the assignment and while grading. Students never see them.
![Grading Notes](../milestone3/img/assignmentNotes.png)

#### Remove Student Modal
Teachers can remove a student or TA from a course from the roster menu.
![Remove Student Modal](../milestone3/img/removeMemberModal.png)


## Edited Views (Milestone 3)

The whole app got redesigned this milestone. New purple palette, new fonts, and light and dark mode. Every page below got the new look on top of the changes listed.

#### Landing Page
Rebuilt with static line art instead of the animated canvas. Theme toggle in the header.
![Landing Page](../milestone3/img/landing.png)

#### Login Page
Restyled to match the new landing page.
![Login Page](../milestone3/img/login.png)

#### Teacher Dashboard
Summary stats, courses with icons, upcoming assignments, grading runs, a calendar, and grade configs. Teachers who are also platform admins get a Platform overview card.
![Teacher Dashboard](../milestone3/img/teacherDashboard.png)

#### Create Course Modal
Restyled to match.
![Create Course Modal](../milestone3/img/createCourseModal.png)

#### Student Dashboard
New student view with courses, upcoming assignments, latest feedback, a calendar, and the next seven days.
![Student Dashboard](../milestone3/img/studentDashboard.png)

#### Course Page
New header, stat cards, and a right rail with the calendar, roster, and an Open grader button. Assignments show a grading-needed badge.
![Course Page](../milestone3/img/course.png)

#### Course Students Page
Roster got a new layout for teachers and TAs. The row menu can now remove a student.
![Course Students Page](../milestone3/img/students.png)

#### TA Course Page
TAs get the same course layout as teachers.
![TA Course Page](../milestone3/img/taCourse.png)

#### Student Course Page
Students see their progress on each assignment.
![Student Course Page](../milestone3/img/studentCourse.png)

#### Assignment View
New header, step cards, and right-hand panels. Added an Overview and a Resources card for files and links on the whole assignment.
![Assignment View](../milestone3/img/assignment.png)

#### Student Assignment View
Students see the Resources card and step cards. Sequential steps unlock after a passing score or using every attempt. Steps can take a File upload (image, PDF, Office doc, text, or zip) separate from code uploads.
![Student Assignment View](../milestone3/img/studentAssignment.png)

#### Grader
Now a two-pane workspace: submission queue on the left, attempt history and grading panel on the right. Same workspace for the assignment, course, and step graders.
![Grader](../milestone3/img/assignmentGrader.png)

#### Step Grading
Uses the two-pane grader too.
![Step Grading](../milestone3/img/stepGrading.png)

#### Progress Overview
Stat cards, search, status filter, step rows, and a class progress rail.
![Progress Overview](../milestone3/img/progressOverview.png)

#### Student Grade Overview
Restyled to match.
![Student Grade Overview](../milestone3/img/studentGrades.png)

#### Grading Runs
New palette. Assignment filters can be searched.
![Grading Runs](../milestone3/img/gradingRuns.png)

#### Grading Run Detail
Main column and a rail. Links to the submission page.
![Grading Run Detail](../milestone3/img/gradingRunDetail.png)

#### Grader Configs
Platform limits moved to a rail.
![Grader Configs](../milestone3/img/graderConfigs.png)

#### Grader Config Form
Split into tabs. Save works from any tab once nothing is missing, and it asks before dropping unsaved changes. Setup commands get baked into a cached image so runs don't need internet.
![Grader Config Form](../milestone3/img/graderConfigForm.png)

#### Logs (Platform Admin)
Restyled tabs and tables.
![Logs](../milestone3/img/logs.png)

#### Users (Platform Admin)
Initials and role pills.
![Users](../milestone3/img/users.png)

#### User Detail (Platform Admin)
Added a rail.
![User Detail](../milestone3/img/userDetail.png)

#### Jobs (Platform Admin)
Restyled. Run now asks for confirmation.
![Jobs](../milestone3/img/jobs.png)


