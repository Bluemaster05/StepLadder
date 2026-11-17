# New Views

#### Course Grader
Grade every assignment in a course from one page. Filter by assignment and step, sort, and grade inline. Teachers and TAs both get it.
![Course Grader](img/courseGrader.png)

#### All Courses Grader
Teachers can grade across every course at once. Opened from the dashboard's Requires grading card.
![All Courses Grader](img/allGrader.png)

#### Assignments Page
Every assignment across all your courses in one list. Search and filter by course or status.
![Assignments Page](img/assignments.png)

#### Platform Admin Dashboard
Real dashboard for platform admins now (it was blank last milestone). Users by role, grading worker health, weekly grading runs, failing steps, recent errors, jobs, and platform settings.
![Platform Admin Dashboard](img/adminDashboard.png)

#### Submission Page
Staff page for one submission. Shows the result, what was submitted, the feedback the student sees, and every grading run for it. Grading runs link here.
![Submission Page](img/submission.png)

#### Grader Config View
Configs now open on a read-only page first. Edit, Duplicate, and Export JSON from here.
![Grader Config View](img/graderConfigView.png)

#### Grader Image Picker
Searchable list of approved grader images instead of a dropdown. Node.js 20 and 24, Python 3.12, Java 21, .NET 10, C/C++, and Ubuntu.
![Grader Image Picker](img/graderConfigImage.png)

#### Step Editor
Steps are created and edited in a tabbed modal. Tabs can be done in any order. Steps can be saved as drafts and publish once every part is filled in. Clicking off the modal doesn't lose changes.
![Step Editor](img/stepEditor.png)

#### Step Editor - Grading Notes
Staff-only notes on how to grade a step. Rich text, HTML, or plain text.
![Step Editor Grading Notes](img/stepEditorNotes.png)

#### Step Editor - Files and Links
Attach files, photos, and links to a step.
![Step Editor Files and Links](img/stepEditorFiles.png)

#### Grading Notes
Teachers and TAs see a step's grading notes on the assignment and while grading. Students never see them.
![Grading Notes](img/assignmentNotes.png)

#### Remove Student Modal
Teachers can remove a student or TA from a course from the roster menu.
![Remove Student Modal](img/removeMemberModal.png)


# Edited Views

The whole app got redesigned this milestone. New purple palette, new fonts, and light and dark mode. Every page below got the new look on top of the changes listed.

#### Landing Page
Rebuilt with static line art instead of the animated canvas. Theme toggle in the header.
![Landing Page](img/landing.png)

#### Login Page
Restyled to match the new landing page.
![Login Page](img/login.png)

#### Teacher Dashboard
Summary stats, courses with icons, upcoming assignments, grading runs, a calendar, and grade configs. Teachers who are also platform admins get a Platform overview card.
![Teacher Dashboard](img/teacherDashboard.png)

#### Create Course Modal
Restyled to match.
![Create Course Modal](img/createCourseModal.png)

#### Student Dashboard
New student view with courses, upcoming assignments, latest feedback, a calendar, and the next seven days.
![Student Dashboard](img/studentDashboard.png)

#### Course Page
New header, stat cards, and a right rail with the calendar, roster, and an Open grader button. Assignments show a grading-needed badge.
![Course Page](img/course.png)

#### Course Students Page
Roster got a new layout for teachers and TAs. The row menu can now remove a student.
![Course Students Page](img/students.png)

#### TA Course Page
TAs get the same course layout as teachers.
![TA Course Page](img/taCourse.png)

#### Student Course Page
Students see their progress on each assignment.
![Student Course Page](img/studentCourse.png)

#### Assignment View
New header, step cards, and right-hand panels. Added an Overview and a Resources card for files and links on the whole assignment.
![Assignment View](img/assignment.png)

#### Student Assignment View
Students see the Resources card and step cards. Sequential steps unlock after a passing score or using every attempt. Steps can take a File upload (image, PDF, Office doc, text, or zip) separate from code uploads.
![Student Assignment View](img/studentAssignment.png)

#### Grader
Now a two-pane workspace: submission queue on the left, attempt history and grading panel on the right. Same workspace for the assignment, course, and step graders.
![Grader](img/assignmentGrader.png)

#### Step Grading
Uses the two-pane grader too.
![Step Grading](img/stepGrading.png)

#### Progress Overview
Stat cards, search, status filter, step rows, and a class progress rail.
![Progress Overview](img/progressOverview.png)

#### Student Grade Overview
Restyled to match.
![Student Grade Overview](img/studentGrades.png)

#### Grading Runs
New palette. Assignment filters can be searched.
![Grading Runs](img/gradingRuns.png)

#### Grading Run Detail
Main column and a rail. Links to the submission page.
![Grading Run Detail](img/gradingRunDetail.png)

#### Grader Configs
Platform limits moved to a rail.
![Grader Configs](img/graderConfigs.png)

#### Grader Config Form
Split into tabs. Save works from any tab once nothing is missing, and it asks before dropping unsaved changes. Setup commands get baked into a cached image so runs don't need internet.
![Grader Config Form](img/graderConfigForm.png)

#### Logs (Platform Admin)
Restyled tabs and tables.
![Logs](img/logs.png)

#### Users (Platform Admin)
Initials and role pills.
![Users](img/users.png)

#### User Detail (Platform Admin)
Added a rail.
![User Detail](img/userDetail.png)

#### Jobs (Platform Admin)
Restyled. Run now asks for confirmation.
![Jobs](img/jobs.png)


# Old Views (Milestone 2)

Milestone 1's views are in [../milestone1/frontend-imgs.md](../milestone1/frontend-imgs.md).

## New Views (Milestone 2)

#### Landing Page
New landing page with an animated canvas background. Links out to create account and log in. (This is temporary, we were testing out some new designs and this one is not going to stay. The overall theme may but too many moving lines)
![Landing Page](../milestone2/img/landing.png)

#### Login Page
Login, register, and create account pages got redesigned to match the landing page. (We really like the design of this page. We are contemplating a redesign of the ui after feature completness. We will likely base that design off of this page.)
![Login Page](../milestone2/img/login.png)

#### Create Course Modal
Teachers can now create courses right from the dashboard. Sequence number, semester, and year are all optional.
![Create Course Modal](../milestone2/img/createCourseModal.png)

#### Course Students Page
Roster for a course. Search, filter by students or TAs, and the menu on each row lets you toggle a student to be a TA.
![Course Students Page](../milestone2/img/students.png)

#### Add Students Modal
Add existing students to a course. Students who haven't signed up yet can be invited by email and they join the course when they create their account.
![Add Students Modal](../milestone2/img/addStudentsModal.png)

#### Student Grade Overview
Shows one student's grades across every assignment in the course. Click an assignment to see their steps. (not sold on the design here. probably going to get some edits.)
![Student Grade Overview](../milestone2/img/studentGrades.png)

#### Progress Overview
Shows how every student is doing on one assignment. (same story here as the last one)
![Progress Overview](../milestone2/img/progressOverview.png)

#### Grader
One place for teachers and TAs to grade a whole assignment. Defaults to "Needs Grading", can sort by most recent or by step. Failed autograde runs show the reason and can be re-run from here.
![Grader](../milestone2/img/assignmentGrader.png)

#### Step Grading
Grade submissions for a single step. Score and feedback inline, or checkoff for checkoff steps.
![Step Grading](../milestone2/img/stepGrading.png)

#### Past Submission Modal
Students can open any past attempt to see what they submitted, their grade, and the autograder feedback.
![Past Submission Modal](../milestone2/img/pastSubmissionModal.png)

#### Grading Runs
Dashboard for every autograder run. Shows worker health, queue counts, median times, steps that fail the most, and a filterable list of runs. There is also a per assignment version.
![Grading Runs](../milestone2/img/gradingRuns.png)

#### Grading Run Detail
Everything about one run. Timeline, result, the grader config it used, stdout/stderr/out.json, the feedback the student sees, downloads, and the activity log (programs run, network attempts, file changes). Can re-run from here.
![Grading Run Detail](../milestone2/img/gradingRunDetail.png)

#### Grader Configs
Grader configs are the environment an autograder runs in. Steps without their own config use the app default. Platform admins can also set platform limits here. (Note the user here is a teacher and platform admin. A plain teacher doesnt see the platform view for editing global settings)
![Grader Configs](../milestone2/img/graderConfigs.png)

#### Grader Config Form
Pick the image, time and memory limits, internet access, file paths, the command, and whether to record an activity log. The side panel shows what the grader receives and which steps use the config.
![Grader Config Form](../milestone2/img/graderConfigForm.png)

#### Logs (Platform Admin)
Errors from the API and grading workers, and the requests they came from. Filterable, with live updates.
![Logs](../milestone2/img/logs.png)

#### Logging Settings
Choose to keep failed requests only or every request, and how many days to keep logs.
![Logging Settings](../milestone2/img/logSettingsModal.png)

#### Jobs (Platform Admin)
Background jobs the server runs on a schedule, like deleting old logs. Shows last and next run and can run a job now.
![Jobs](../milestone2/img/jobs.png)

#### Users (Platform Admin)
Every account on the platform. Search, filter by role, and create users.
![Users](../milestone2/img/users.png)

#### User Detail (Platform Admin)
Edit a user's role, name, email, or password, or delete the account.
![User Detail](../milestone2/img/userDetail.png)


## Edited Views (Milestone 2)

#### Dashboard
Sidebar now has Grading runs, Grader configs, Logs, Users, and Jobs for platform admins. Added an "Add Course" button. App version shows under the user in the sidebar. Purple accent color now.
![Dashboard](../milestone2/img/teacherDashboard.png)

#### Course Page
Students card now shows enrolled student and TA counts with a link to the roster. Needs grading shows a real count. Assignments show real due dates and a published / not published badge.
![Course Page](../milestone2/img/course.png)

#### Assignment Creation Form
Added a date picker for the due date (defaults the time), and options to publish to students and make steps sequential.
![Assignment Creation Form](../milestone2/img/assignmentForm.png)

#### Step Creation Form
Added number spinners, minimum score to pass, attempt limits, max upload size, and a grader config picker for autograded steps.
![Step Creation Form](../milestone2/img/stepForm.png)

#### Assignment View
Added Grader, Grading runs, and Progress Overview buttons. Steps show their submission status and locked steps are marked, but staff can still open them.
![Assignment View](../milestone2/img/assignment.png)

#### Step Edit Mode
Edit a step in place with a live preview of the HTML in an isolated frame. Can save as draft or delete the step.
![Step Edit Mode](../milestone2/img/stepEdit.png)

#### Student Step View
Students now see live autograding status, their attempt history, re-attempt a step, and continue to the next step. Header shows their points for the assignment.
![Student Step View](../milestone2/img/studentAssignment2.png)

#### No Submission Steps
Steps that don't need a submission can just be marked complete.
![No Submission Steps](../milestone2/img/studentAssignment.png)


