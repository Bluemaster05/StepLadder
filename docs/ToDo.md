# To Do List for the Project

## Symbol Key

| Symbol | Description |
| --- | --- |
| ❌ | Not Started |
| 🔄 | In Progress. uses "- {name}" to show whos working on it  |
| ✅ | Done |

## Client

### Create Views for the project. (Mostly Shinny)

- new 404 page also cute cards for lvl 500 status codes
- fix student/ta/teacher dashboard for mobile (check)
-- > hamburger menu for landing page for (log in, theme change, etc)
--> next step component cut off
- if something is marked complete, i want that button to change so that you don't continously click the "mark complete" button wo any UI change
- the main student page should allow teachers to invite students to the platform, they should be required to select the course they are inviting them to, tho
- ✅ adding a minimal animation of stepladder logo on start dashboard page
- add logo!!
- add animation for opening next step
- submitting step for grading behavior weird (check if still weird)
- viewing attempts in grading overview - should be most recent at the top (check)
- the student info popup inside view students page should open top left instead of bottom bc the last students get cut off by screen (check)
- overdue flag/due in __ days card for users
- separate assignments by current/past (add divider?), also something to represent that the assignment is closed/no longer editable
- when you click to create new step, i want to exit editing mode if it's on
- change sidebar grading runs to "all grading runs"
- what should be in the text box when there are no instructions - i don't want it to be "complete the instructions.." (check)
- change "reattempt step" button to "closed" or something when the due date is past or the assignment is closed..

- ✅ check the behavior of ui of a MULTI (like 20) step assignments for a grader page => add pagignation to view attempts rather than scrolling through attempts
- ✅ student roster page & grader/progress overview page redesign
- ✅ student view: view attempt components make different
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
- Invite Students ✅ (PR #15; follow-up: issue #16, invites can be claimed by anyone registering with the invited email)
- Assign Students to Courses (Standard Course Membership View) ✅
- Assign Students to TA a Course (Standard Course Membership View) ✅
- Create Assignments ✅
- Create Assignment Steps ✅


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
- Invite Teachers ❌ (admins can already create teacher accounts from the Users page; no emailed invite yet)
- View Platform Statistics ✅ (platform admin dashboard, PR #36)
- View Logs ✅ (PR #6)
- Platform Jobs ✅ (PR #11)
- Manage Platform Settings 🔄 - hold

### Authentication

#### Frontend Lib Code (Mostly Logan)

- Login ✅
- Logout✅
- Register ✅
- Forgot Password ❌
- Change Password ❌ (admins can change anyone's from the Users page, PR #13; users can't change their own yet)
- Change Email ❌ (same: admin only for now)
- Refresh Token Login for repeated Signin ✅ - LG


## Server

### Create Endpoints for the following:

#### Authentication

- Refresh Token Login for repeated Signin ✅ - LG

### Background Tasks / Services

- Cleanup Submission Files After Classes are finished or removed. ❌ (the platform jobs system from PR #11 can run it once written)
- sanitize HTML inputs from professors with DOM Purify. ✅ (PR #10)

### Submissions Pipeline

- Plan how to redesign Teacher Code AutoGrading so that student code can be ran but also be safe so students can't change their grade or affect the enviorment. (This might be safe already but needs to be gone over) ✅

## Docs

- Make a doc for tracking the different routes we want and what they'll do, Access on the for auth, etc... - ❌

## Global

- Clean up code smells. (Generated as anys and as unknowns) - 🔄 - on temp hold (11/17: no `as any` left; 22 `as unknown as` remain)