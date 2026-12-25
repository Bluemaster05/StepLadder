# To Do List for the Project

## Symbol Key

| Symbol | Description |
| --- | --- |
| ❌ | Not Started |
| 🔄 | In Progress. uses "- {name}" to show whos working on it  |
| ✅ | Done |

## Client

### Create Views for the project. (Mostly Shinny)

- ✅ check the behavior of ui of a MULTI (like 20) step assignments for a grader page => add pagignation to view attempts rather than scrolling through attempts (grader, student view and the per-step grading overview all page through attempts)
- ✅ student roster page & grader/progress overview page redesign
- 🔄 fix student/ta/teacher dashboard for mobile (12/14: dashboards have breakpoints and the app shell gets a hamburger menu under 768px)
-- > hamburger menu for landing page for (log in, theme change, etc) (still none; the landing header just spaces out on small screens)
--> ✅ next step component cut off (the Up next card wraps now)
- if something is marked complete, i want that button to change so that you don't continously click the "mark complete" button wo any UI change (still says "Mark complete and continue" after it's complete)
- the main student page should allow teachers to invite students to the platform, they should be required to select the course they are inviting them to, tho (All Students page has a course filter and Manage roster links, no invite yet)
- ✅ adding a minimal animation of stepladder logo on start dashboard page (56f309b)
- ✅ student view: view attempt components make different
- add animation for opening next step
- submitting step for grading behavior weird (check if still weird)
- ✅ viewing attempts in grading overview - should be most recent at the top (done: newest first everywhere)
- ✅ the student info popup inside view students page should open top left instead of bottom bc the last students get cut off by screen (roster opens a dialog and All Students expands rows inline, so nothing gets cut off)
- 🔄 overdue flag/due in __ days card for users (student dashboard has an Overdue badge; no "due in N days" yet)
- 🔄 separate assignments by current/past (add divider?), also something to represent that the assignment is closed/no longer editable (closed and past-due assignments show a Closed badge and take no more work; teacher Assignments page has Upcoming / Past due filters; student course page has no split)
- ✅ when you click to create new step, i want to exit editing mode if it's on (steps are edited in one modal now, so there's no edit mode to leave)
- change sidebar grading runs to "all grading runs" (still "Grading runs")
- what should be in the text box when there are no instructions - i don't want it to be "complete the instructions.." (still "Complete the instructions and submit your work below")
- ✅ change "reattempt step" button to "closed" or something when the due date is past or the assignment is closed.. (the server refuses the submission too; teachers can allow late work or close an assignment in its settings)
- archived courses should be read-only (course page shows an Archived badge, but editing still works)

- ✅ light mode color fix (shinny)
- ✅ edit mode for each step
- ✅ "Progress Overview" RENAME for grade overview INSIDE assignment page, "Grade Overview" for ALL grade/students inside student (shinny)
- ✅ **bug**: when a student user reattempts a step and submits it, the view automatically give student full credit even when previous attempt wasn't full credit
- ✅ viewing students - change header to be "All Students" w/ class name as subtext (shinny)
- ✅ viewing individual grades should be INSIDE the students (shinny)
- ✅ change dashboard view for ta and teacher
- ✅ get rid of the no submission required box
- ✅ add student modal should not show alr enrolled students
- ✅ simplify/clean up grader pages - too many boxes and lines and everything going on (two-pane grader, PR #36)
- ✅ centeralized page for all steps needing grading
- ✅ ROUND EGDES switch!
- ✅ maybe switch the buttons at the top in assignment to be icons & then we can have notification bubbles next to them (e.g. grading needed num)
- ✅ add a progress overview link to the course dashboard main page (next to the assignments) and change the published status to a icon
- ✅ no endpoint for removing student from course? (still none as of 10/26. The Users page tells admins to remove a student from their courses before changing their role, so this blocks that too)
- ✅ platform admin dashboard (filled in with PR #36)
- ✅ button consistency
- ✅ redesign create step modal lwk (tabbed step editor, PR #46)


#### Teacher

- View Courses ✅
- Invite Students ✅ (PR #15; invited emails get a sign-up link, and invites are only claimed once the email is verified, which fixes issue #16)
- Assign Students to Courses (Standard Course Membership View) ✅
- Assign Students to TA a Course (Standard Course Membership View) ✅
- Create Assignments ✅
- Create Assignment Steps ✅
- Archive Courses ✅ (PR #66)
- Grading Playground for building and testing graders ✅ (PRs #48, #50, #64)
- Let coding agents use the playground over MCP ✅ (PR #49)
- See my own storage usage ✅ (PR #61)


#### TA

- View Courses (TA courses and Standard Student Courses) ✅
- View Student Submissions ✅
- Check-off Steps ✅

#### Student

- View Courses ✅
- View Assignments ✅
- View Grades for Assignments and Steps ✅
- Submit Steps ✅
    
#### Platform Admin

- Manage Users ✅ (Users page: create, search, per-user page for role/name/email/password and delete. PRs #8, #13, #14, #17)
- Invite Teachers ✅ (Create user can email a link for the new account to choose its own password)
- View Platform Statistics ✅ (platform admin dashboard, PR #36)
- View Logs ✅ (PR #6)
- Platform Jobs ✅ (PR #11)
- View Storage Usage and manage the Docker image cache ✅ (PR #61)
- Manage Platform Settings 🔄 - hold (platform limits, logging, playground shells and coding agent access can be set; there's no single settings page yet)

### Authentication

#### Frontend Lib Code (Mostly Logan)

- Login ✅
- Logout✅
- Register ✅
- Forgot Password ✅ (emailed reset link, docs/Email.md)
- Change Password ❌ (admins can change anyone's from the Users page, PR #13; users can't change their own yet)
- Change Name ✅ (Edit profile in the user menu)
- Change Email ✅ (Settings page; the new address confirms by email)
- Refresh Token Login for repeated Signin ✅ - LG


## Server

### Create Endpoints for the following:

#### Authentication

- Refresh Token Login for repeated Signin ✅ - LG

### Background Tasks / Services

- Cleanup Submission Files After Classes are finished or removed. ❌ (courses can be archived now, PR #66, but their files are kept. Jobs exist for old logs, grader images and image tarballs, not submission files)
- Prune old grader images, dangling images and image tarballs ✅ (platform jobs + Storage page, PR #61)
- Measure storage usage on a schedule ✅ (PR #61)
- sanitize HTML inputs from professors with DOM Purify. ✅ (PR #10)

### Submissions Pipeline

- Plan how to redesign Teacher Code AutoGrading so that student code can be ran but also be safe so students can't change their grade or affect the enviorment. (This might be safe already but needs to be gone over) ✅
- Sandbox process for playground runs and shells ✅ (PR #48)
- Allow Docker inside grading runs with Sysbox ✅ (PR #65)
- Lock grader image builds in Redis so only one process builds an image ✅ (PR #63)

## Docs

- Make a doc for tracking the different routes we want and what they'll do, Access on the for auth, etc... - ❌

## Global

- Clean up code smells. (Generated as anys and as unknowns) - 🔄 - on temp hold (12/14: no `as any` left; 28 `as unknown as` remain)