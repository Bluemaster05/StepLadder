# New Views

#### Landing Page
New landing page with an animated canvas background. Links out to create account and log in. (This is temporary, we were testing out some new designs and this one is not going to stay. The overall theme may but too many moving lines)
![Landing Page](img/landing.png)

#### Login Page
Login, register, and create account pages got redesigned to match the landing page. (We really like the design of this page. We are contemplating a redesign of the ui after feature completness. We will likely base that design off of this page.)
![Login Page](img/login.png)

#### Create Course Modal
Teachers can now create courses right from the dashboard. Sequence number, semester, and year are all optional.
![Create Course Modal](img/createCourseModal.png)

#### Course Students Page
Roster for a course. Search, filter by students or TAs, and the menu on each row lets you toggle a student to be a TA.
![Course Students Page](img/students.png)

#### Add Students Modal
Add existing students to a course. Students who haven't signed up yet can be invited by email and they join the course when they create their account.
![Add Students Modal](img/addStudentsModal.png)

#### Student Grade Overview
Shows one student's grades across every assignment in the course. Click an assignment to see their steps. (not sold on the design here. probably going to get some edits.)
![Student Grade Overview](img/studentGrades.png)

#### Progress Overview
Shows how every student is doing on one assignment. (same story here as the last one)
![Progress Overview](img/progressOverview.png)

#### Grader
One place for teachers and TAs to grade a whole assignment. Defaults to "Needs Grading", can sort by most recent or by step. Failed autograde runs show the reason and can be re-run from here.
![Grader](img/assignmentGrader.png)

#### Step Grading
Grade submissions for a single step. Score and feedback inline, or checkoff for checkoff steps.
![Step Grading](img/stepGrading.png)

#### Past Submission Modal
Students can open any past attempt to see what they submitted, their grade, and the autograder feedback.
![Past Submission Modal](img/pastSubmissionModal.png)

#### Grading Runs
Dashboard for every autograder run. Shows worker health, queue counts, median times, steps that fail the most, and a filterable list of runs. There is also a per assignment version.
![Grading Runs](img/gradingRuns.png)

#### Grading Run Detail
Everything about one run. Timeline, result, the grader config it used, stdout/stderr/out.json, the feedback the student sees, downloads, and the activity log (programs run, network attempts, file changes). Can re-run from here.
![Grading Run Detail](img/gradingRunDetail.png)

#### Grader Configs
Grader configs are the environment an autograder runs in. Steps without their own config use the app default. Platform admins can also set platform limits here. (Note the user here is a teacher and platform admin. A plain teacher doesnt see the platform view for editing global settings)
![Grader Configs](img/graderConfigs.png)

#### Grader Config Form
Pick the image, time and memory limits, internet access, file paths, the command, and whether to record an activity log. The side panel shows what the grader receives and which steps use the config.
![Grader Config Form](img/graderConfigForm.png)

#### Logs (Platform Admin)
Errors from the API and grading workers, and the requests they came from. Filterable, with live updates.
![Logs](img/logs.png)

#### Logging Settings
Choose to keep failed requests only or every request, and how many days to keep logs.
![Logging Settings](img/logSettingsModal.png)

#### Jobs (Platform Admin)
Background jobs the server runs on a schedule, like deleting old logs. Shows last and next run and can run a job now.
![Jobs](img/jobs.png)

#### Users (Platform Admin)
Every account on the platform. Search, filter by role, and create users.
![Users](img/users.png)

#### User Detail (Platform Admin)
Edit a user's role, name, email, or password, or delete the account.
![User Detail](img/userDetail.png)


# Edited Views

#### Dashboard
Sidebar now has Grading runs, Grader configs, Logs, Users, and Jobs for platform admins. Added an "Add Course" button. App version shows under the user in the sidebar. Purple accent color now.
![Dashboard](img/teacherDashboard.png)

#### Course Page
Students card now shows enrolled student and TA counts with a link to the roster. Needs grading shows a real count. Assignments show real due dates and a published / not published badge.
![Course Page](img/course.png)

#### Assignment Creation Form
Added a date picker for the due date (defaults the time), and options to publish to students and make steps sequential.
![Assignment Creation Form](img/assignmentForm.png)

#### Step Creation Form
Added number spinners, minimum score to pass, attempt limits, max upload size, and a grader config picker for autograded steps.
![Step Creation Form](img/stepForm.png)

#### Assignment View
Added Grader, Grading runs, and Progress Overview buttons. Steps show their submission status and locked steps are marked, but staff can still open them.
![Assignment View](img/assignment.png)

#### Step Edit Mode
Edit a step in place with a live preview of the HTML in an isolated frame. Can save as draft or delete the step.
![Step Edit Mode](img/stepEdit.png)

#### Student Step View
Students now see live autograding status, their attempt history, re-attempt a step, and continue to the next step. Header shows their points for the assignment.
![Student Step View](img/studentAssignment2.png)

#### No Submission Steps
Steps that don't need a submission can just be marked complete.
![No Submission Steps](img/studentAssignment.png)


# Old Views (Milestone 1)

#### Base App Dashboard
This is the base dashboard for the app. It is very subject to change. Right now we are putting an emphasis on base functionality. Afterwords we will be adding alot of other stats to all the views.
![Dashboard](../milestone1/img/dashboard.png)

#### Course page
This is the current teacher courses view. The current course membership view is set to change to be easier to use and be more useable. Like above more stats will be added later.
![Course Page](../milestone1/img/course.png)

#### Assignment creation form
Base Assignment creation form, nothing special here. Allows teacher to hide assignment until its done being made.
![Assignment Creation Form](../milestone1/img/assignmentForm.png)

#### Step Creation Form
Step Creation form. In the future it may be desired to make a draft step cause it can be a long process. We will see how the flow evolves. Allows you to select Submission types of "none | plainText | richtext | codezip". Also allows grading type selection of "none | checkoff | autograde". Allows content type to be either Rich Text or HTML provided by teacher for ultimate style control.
![Step Creation Form](../milestone1/img/stepForm.png)

#### Assignment View
This is subject to change because the Teacher view will get alot more stats and controls. This provides base naviagtion and control of steps for editing and creation.
![Steps View](../milestone1/img/Steps.png)

#### Rendered Step in student View
This shows what a rendered step looks like. This on has the rich text option where the teacher used a rich text editor to make their step content. Even supports Images!!!
![Rendered Step](../milestone1/img/RenderedStep.png)

#### Rich Text Editor
This shows of what the rich text editor looks like. Allos for standard Headings, italics, bolds, horizontal rules, lists, blockquotes, code, links, and images. Even undo and redo.
![Rich Text Editor](../milestone1/img/RichTextForm.png)

#### Rendered IFrame HTML Viewer
This shows what the HTML renderer looks like in a step. Convient because it loks like its just a normal part of the page but completly isolates the page from the rest of the app. Makes it so that we dont have to worry about the professor HTML conficting with our site.
![Rendered IFrame HTML Viewer](../milestone1/img/RenderedHTML.png)
