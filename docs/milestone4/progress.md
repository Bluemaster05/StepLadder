## Progress

### Stats

#### Repo Stats
- Total Lines of code added: 48,122 (38,871 without generated files like yarn.lock, the openapi schema and the MikroORM migration snapshot)
- Total Lines of code removed: 8,257 (4,089 without generated files)
- 75 commits on main.
- 87 commits to all branches.

#### Hours Stats

- LG __ hours programming (Tracked with wakatime.) (Programming time in editor only)


### Changelog / Work Completed.

- Redesigned the course roster and added an all-courses Students page. (Frontend) [PR #47]
- Student steps endpoint returns step titles. (Backend) [PR #47]
- Redesigned the student grade overview page. (Frontend) [PR #47]
- Roster members open with role and remove actions. Details later moved inline in the roster. (Frontend) [PR #47, 472c497]
- Added sidebar icons for Logs, Users and Jobs. (Frontend) [f6e949d]
- Redesigned the student step submission area. (Frontend) [f4b63dd]
- Pulled the grader run out of the grading worker so other features can reuse it. (Backend) [92800ac]
- Added the Grading Playground: labs, samples and a sandbox process for testing graders without an assignment. (Backend and Frontend) [PR #48]
- Playground shells: a real terminal in the grading container that steps through setup, build, workspace and run. (Backend and Frontend) [PR #48]
- Playground runs stream the grader's output live and save workspace checkpoints. (Backend and Frontend) [PR #48]
- Playground labs have Config, Shell and Runner tabs. (Frontend) [PR #48]
- Teachers' coding agents can use the playground over MCP with API tokens. Added a Coding agents page. (Backend and Frontend) [PR #49]
- Agent MCP calls show in the lab and the page refreshes live. (Backend and Frontend) [PR #49]
- A lab's config and grader can be saved to a step. (Backend and Frontend) [PR #50]
- Documented PUBLIC_API_URL and PUBLIC_APP_URL in the server env example. (Docs) [PR #52]
- Copy buttons work when the site is served over plain HTTP. (Frontend) [PR #54]
- Fixed spacing on the agent token form. (Frontend) [PR #55]
- Added a "Can't reach StepLadder" screen when the API is down. (Frontend) [PR #56]
- Fixed the production build of the agents page. (Frontend) [9f46523]
- Attempt details show inline with a pager instead of a modal. (Frontend) [b00b38a]
- Changed how step grades show and which attempt counts as the final score. (Frontend) [3b73229]
- Added a storage usage page with used-of-total bars and Docker image cache management. (Backend and Frontend) [PR #61]
- Sidebar is grouped into collapsible sections. (Frontend) [PR #62]
- Each grader image tag is locked in Redis so only one process builds it. (Backend) [PR #63]
- Teachers can download and replace playground samples. Tab bars that don't fit get scroll arrows. (Backend and Frontend) [PR #64]
- Grader configs can allow Docker inside grading runs (Sysbox), with a disk cap, image limits and cleanup. (Backend and Frontend) [PR #65]
- Teachers can archive a course from an Edit course window, with a confirm popup. Added an archived courses page. (Backend and Frontend) [PR #66]
- Refreshed the landing page, dashboards and app shell. (Frontend) [3972c85, 4da5aba]
- Refreshed course and assignment pages. Students can jump straight to their next step. (Frontend) [cd0b966]
- Animated the StepLadder logo and polished the sidebar. (Frontend) [56f309b, 874c2af]
- Fixed a crash when opening an archived course. (Frontend) [85ae86f]
- New steps default to no submission. (Backend and Frontend) [PR #67]
- Bumped the version to 0.1.3 and 0.1.4. [e9bd18a, 723a9b5]
