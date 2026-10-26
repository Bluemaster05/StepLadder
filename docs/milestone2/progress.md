## Progress

### Stats

#### Repo Stats
- Total Lines of code added: 84,891 (79,733 without generated files like yarn.lock and the openapi schema)
- Total Lines of code removed: 14,847
- 129 commits on main.
- 141 commits to all branches.

#### Hours Stats

- LG 57.3 hours programming (Tracked with wakatime.) (Programming time in editor only)


### Changelog / Work Completed.

- Added grading workflows and refreshed auth UI. (Frontend) [fa9c1f1]
- Changed large content columns to text to fix 500 error on large input. (Backend) [e3f1576]
- Added server-side validation pipes for student uploads and grading files. (Backend) [07536c9]
- Fixed rich text editor browser warnings. (Frontend) [247969d]
- Refactored all views to the Container / Presenter pattern. (Frontend) [7a787c9, b31f460]
- Added frontend architecture and hooks docs. (Docs) [c6dee7e, b881b43]
- Staff can view locked assignment steps. (Backend and Frontend) [01831a8]
- Added no-submission step completion. (Backend and Frontend) [52c719f]
- Added step attempt history and submission status. (Backend and Frontend) [d97a706]
- Added publish confirmation and assignment design changes. (Frontend) [e9fed96]
- Audited grading workflow and fixed bugs. (Backend) [631d68f]
- Created submissions module with Docker grading worker. (Backend) [7a3e09f]
- Added live autograding status and regrade. (Backend and Frontend) [a55ead8]
- Improved grading queue resilience. (Backend) [8edf5ee]
- Added minimum passing scores for steps. (Backend and Frontend) [ed86302]
- Grading worker runs as its own process. (Backend) [002f3b4]
- Removed student test-run submission flow. (Frontend) [5113f90]
- Every grading run is recorded with its output. (Backend) [0d4a895]
- Added grading runs views for teachers and TAs. (Frontend) [a514dda]
- Added grader configs and step config picker. (Backend and Frontend) [cff3775, e9e897f]
- Expanded backend tests and added coverage gates. (Backend) [867f9e9, 48ea3b9]
- Hardened auth, access control, and DTO validation. (Backend) [ef7d5be]
- Added per-step upload limits and zip uploads. (Backend and Frontend) [469b1f4]
- Added student points in assignment header. (Frontend) [623137c]
- Added step deletion. (Frontend) [22f56a5]
- Track and show graders on submissions. (Backend and Frontend) [f2690f6]
- Added grading activity log (strace) and hardened grading containers. (Backend and Frontend) [PR #2]
- Added progress overview for TAs and teachers. (Frontend) [3a69879]
- Added unified assignment grader for teachers and TAs. (Frontend) [dc2cff9]
- Overhauled seed data with profiles and real grading fixtures. (Backend) [PR #3]
- Added student grade overview pages. (Frontend) [fc115f7]
- Staff can re-run grading per run or per student's latest submission. (Backend and Frontend) [PR #4]
- Added meeting notes. (Docs) [33bae32]
- Added create course modal. (Frontend) [ad2ce1b]
- Improved grading updates and step editing. (Frontend) [4ff09dc]
- Hardened production config and deployment. (Backend) [58f3444]
- Show app version in sidebar. (Frontend) [b17c739]
- Added platform logging for errors and requests. (Backend) [PR #6]
- Added platform admin logs page. (Frontend) [PR #6]
- Users can have multiple roles (teacher + platform admin). (Backend and Frontend) [PR #7]
- Added Users page for platform admins. (Backend and Frontend) [PR #8]
- Added platform admin dashboard. (Frontend) [PR #9]
- Sanitize teacher HTML with DOMPurify. (Backend) [PR #10]
- Added platform jobs with interval or cron schedules. (Backend and Frontend) [PR #11]
- Admins can change a user's email or password. (Backend and Frontend) [PR #13]
- Added first and last names for users. (Backend and Frontend) [PR #14]
- Added course invites by email before signup. (Backend and Frontend) [PR #15]
- Added user detail page for admin edits. (Frontend) [PR #17]
