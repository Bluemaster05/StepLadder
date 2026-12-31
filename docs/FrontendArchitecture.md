# Frontend Architecture: Container / Presenter Pattern

This document outlines the architectural standard for all frontend pages and views in StepLadder.

---

## 1. Core Principle: Separation of Data Retrieval from Rendering

To maintain high performance, avoid over-fetching, and ensure maintainable code, all views must separate **data fetching & state orchestration** from **visual presentation**.

```
┌────────────────────────────────────────────────────────┐
│  Page / Container Layer (`page.tsx`)                   │
│  - Reads route params (`useParams`)                    │
│  - Executes targeted data fetching (`loadXData`)       │
│  - Manages modal / lifecycle / mutation state          │
│  - ZERO UI markup outside of layout wrapper/modals     │
└──────────────────────────┬─────────────────────────────┘
                           │ Passes pure props & callbacks
                           ▼
┌────────────────────────────────────────────────────────┐
│  Presentational Component Layer (`components/<feature>`)│
│  - Pure UI rendering based on props                    │
│  - ZERO direct API calls or data fetching effects      │
│  - Semantic HTML, CSS modules (`DESIGNSPEC.md`)        │
│  - Role-specific views when layouts diverge            │
└────────────────────────────────────────────────────────┘
```

---

## 2. Containers (Page Level: `app/.../page.tsx`)

Each route `page.tsx` acts as a **Container**:

1. **Targeted Data Loaders**:
   - Each page defines its own dedicated loader (e.g., `loadStudentCourseData`, `loadTeacherCourseData`, `loadTaCourseData`).
   - **Never write monolithic, "catch-all" data fetching functions** that attempt to handle multiple roles simultaneously with complex `if/else` checks.

2. **No Over-Fetching**:
   - Fetch **only** what that specific role and page view actually needs.
   - *Example*: On the course pages, teachers and TAs don't need student step progress (`getStepProgress`); students never need teacher course member rosters (`getCourseMembers`) or the grading queue (`listGraderQueue`).
   - When a page only shows a number, ask for the number (e.g. `getGraderQueueCounts`), not the rows to count.
   - Check what the view actually renders before removing a call. For example, the teacher and TA **assignment** pages do use `getStepProgress`, because it drives the step lock badges and the "x/y steps complete" counter.

3. **State & Action Orchestration**:
   - Manages loading states (`loading = true/false`), modals, and mutations (e.g., toggling published status).
   - Passes data and event callbacks as props into the presentational components.

---

## 3. Presenters (Component Views: `components/<feature>/`)

Presentational components live inside `src/app/components/<feature>/` and strictly follow these rules:

1. **Props-Driven**:
   - Accept typed data props (e.g., `assignments`, `stats`, `courseTitle`, `loading`) and action callbacks (e.g., `onTogglePublish`, `onOpenCreate`, `onOpenEdit`).
   - Never import or call API clients (`@/lib/api/*`) directly within presentational views.

2. **Role-Specific Views Over Megacomponents**:
   - When different roles (Student, Teacher, TA) have distinct layouts, permissions, or information density, create dedicated presentational components (e.g., `TeacherCourseView`, `StudentCourseView`, `TaCourseView`).
   - Do not bundle divergent role views into a single monster component with nested role branches.

3. **Standard Folder Structure**:
   ```
   src/app/components/<feature>/
   ├── types.ts                   # Prop types, data models, formatting helpers
   ├── Teacher<Feature>View.tsx   # Presentational view for teachers
   ├── Student<Feature>View.tsx   # Presentational view for students
   ├── Ta<Feature>View.tsx        # Presentational view for TAs
   └── index.ts                   # Barrel export
   ```
   - If every role sees the **same layout**, use a single `<Feature>View` instead of copies per role (e.g., `DashboardView`, `StepGradingView`).
   - Large views can be split into smaller shared presenters inside the same folder (e.g., `StepCard`, `StepEditForm`, `StepSubmissionArea`) that the role views compose.

4. **UI-Only State Is Allowed**:
   - Presenters may keep purely visual state that never leaves the component: filter tabs, search boxes, accordion/expanded toggles, popover menus, "View Raw" toggles.
   - Anything that is loaded from, sent to, or derived for the API (data, form drafts that get saved, saving/loading flags) belongs in the container.

5. **Modals: Presenter + Hook + Modal Container**:
   - A modal's markup is a presenter in its feature folder (e.g., `components/students/AddStudentsModal.tsx`). It receives `isOpen`, `onClose`, and one state object (`state` / `form`) produced by a hook. DOM-only behaviour stays in the presenter: refs, the Escape-key listener, backdrop clicks, and `if (!isOpen) return null`.
   - The modal's data and form logic lives in a hook (`useAddStudents`, `useAssignmentForm`, `useCreateStepForm`).
   - A small **modal container** component calls the hook and renders the presenter. It lives next to the page that uses it (e.g., `teacher/courses/[courseId]/students/AddStudentsModalContainer.tsx`). Keeping the hook inside this component, rather than in `page.tsx`, keeps the modal's state local. Typing in the modal then re-renders only the modal, not the whole page. When the form should start fresh on every opening, the container returns null while closed and renders an inner component that calls the hook (e.g. `AddStudentsModalContainer`), instead of resetting the state in an effect. This also matters for modals that copy props into state (`AddStudentsModal` syncs `enrolledUserIds`): hosting that hook in the page would loop on every page render.
   - If the page's presenter needs the modal in a specific spot in its markup, the page passes the container in as a `ReactNode` slot prop:
     ```tsx
     // page.tsx (container)
     <TeacherStudentsView
       ...
       addStudentsModal={<AddStudentsModalContainer isOpen={isAddModalOpen} ... />}
     />

     // TeacherStudentsView.tsx (presenter)
     {addStudentsModal}
     ```

6. **Route-Level Shells and Standalone Pages Follow the Same Split**:
   - `(app)/layout.tsx` is a container: it reads `usePathname()`, calls `useAppShellData`, and renders the `AppShell` presenter (`components/app-shell/`). Route math (active course/assignment, breadcrumbs, dashboard link) lives in pure helpers in `app-shell/types.ts` and in the presenter.
   - `login/page.tsx` and `register/page.tsx` call `useLogin` / `useRegister` and render `LoginView` / `RegisterView` from `components/auth/`.

---

## 4. Shared Container Hooks (`src/lib/hooks/`)

When several role pages need the **same** data loading or mutations, put that container logic in a hook under `client/src/lib/hooks/` instead of copying it into every `page.tsx`.

1. **Hooks are container code**:
   - They may import API clients (`@/lib/api/*`) and own state, effects, and mutation handlers.
   - Only containers call them: `page.tsx`, `layout.tsx`, modal containers, or other hooks. Presenters never import from `@/lib/hooks`.
   - Hooks may import types and pure helpers from a feature's `types.ts` (e.g., `@/app/components/assignment/types`), but never presentational components.

2. **When to use a hook vs. a page loader**:
   - **Page loader** (`load<Role><Page>Data` inside `page.tsx`): the data or logic is used by only one page, or differs per role.
   - **Shared hook**: two or more pages run identical logic (e.g., teacher and TA grading, or submissions on all three assignment pages).
   - A hook must not branch on role. If behaviour differs by role, pass it in as an argument or keep that part in each page. Role-only logic gets its own hook (e.g., `useStepEditing` is teacher-only).

3. **Naming and return shape**:
   - Name hooks `use<Thing>` in a file of the same name (`useStepGrading.ts`).
   - Return the state and handlers a view needs. Handlers the presenter will call use the `on<Action>` prop names, so pages can pass them straight through (e.g., `useStepSubmissions` returns a `StepSubmissionState` that is passed as one `submission` prop).

4. **Current hooks**:

   | Hook | Used by | Responsibility |
   |---|---|---|
   | [`useGraderQueue`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useGraderQueue.ts) | every grader page | The grader's submissions, 50 rows at a time (search, filters and sort run on the server), the open student's work with the attempts of each step that is expanded, grade drafts, saving and re-running. Which list and student are open is in the URL (`useGraderLocation`). Live mode lists only work graded by hand and refreshes every 5 seconds without moving the open work |
   | [`useGraderStudents`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useGraderStudents.ts) | `useGraderQueue` | The grader's Students list, 50 per page, with how much of each student's work needs grading |
   | [`useStepGrading`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useStepGrading.ts) / [`useAssignmentGrader`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useAssignmentGrader.ts) / [`useCourseGrader`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useCourseGrader.ts) / [`useAllCoursesGrader`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useAllCoursesGrader.ts) | the grader page of that scope | The page's header data, plus `useGraderQueue` |
   | [`useAssignmentGradingCounts`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useAssignmentGradingCounts.ts) | teacher & TA assignment pages | How many students need grading and have submitted per step; refreshes after grading and polls while visible |
   | [`useAssignmentSimilarity`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useAssignmentSimilarity.ts) | teacher & TA similarity pages | Groups of similar submissions 20 at a time (filtered on the server), each step's last check, reviewing, and checking a step now |
   | [`useSimilarityCompare`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useSimilarityCompare.ts) | `SimilarityCompareModalContainer` | Two submissions side by side: matching files, the open file, reviewing the pair |
   | [`useSolutionSimilarity` / `useFlagSimilarityForm`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useSolutionSimilarity.ts) | `GraderSimilarityContainer` (every grader page) | Flags on the open submission, and flagging it by hand |
   | [`useCheckConfirmations`](../client/src/lib/hooks/useCheckConfirmations.ts) | grader configs page, for platform admins and viewers | Confirmed grader checks, 10 at a time (searched and paged on the server) |
   | [`useAssignmentSteps`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useAssignmentSteps.ts) | teacher, TA & student assignment pages | Loads assignment, steps, and step progress; expanded-step state; `toggleStep`, `expandStep`, `reload` |
   | [`useStepSubmissions`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useStepSubmissions.ts) | teacher, TA & student assignment pages | Rich text, plain text, and file submission drafts, feedback, and submit actions |
   | [`useStepEditing`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useStepEditing.ts) | teacher assignment page only | Edit mode, inline step edit draft, HTML file upload, save step |
   | [`useCreateStepForm`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useCreateStepForm.ts) | `CreateStepModalContainer` | Create Step form state, loads submission/grading types and next order on open, create step |
   | [`useAssignmentForm`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useAssignmentForm.ts) | `CreateAssignmentModalContainer` | Create/Edit Assignment form state, loads the assignment in edit mode, create/update |
   | [`useAddStudents`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useAddStudents.ts) | `AddStudentsModalContainer` | Searches students on the server as you type, enrolls one in the course, invites by email |
   | [`useAdminUsersPage`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useAdminUsersPage.ts) | `teacher/users/page.tsx` (platform admins) | Pages through users 25 at a time (search, role tab and page run on the server), the signed-in admin; change account type, delete, reload after create |
   | [`useCreateUserForm`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useCreateUserForm.ts) | `CreateUserModalContainer` | Create User form state (email, password, account type), create, clear on close |
   | [`useAppShellData`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useAppShellData.ts) | `(app)/layout.tsx` | Profile, sidebar courses, whether feedback is on, current assignment for the breadcrumb, logout |
   | [`useLogin`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useLogin.ts) / [`useRegister`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useRegister.ts) | login / register pages | Form state, validation, and submit |
   | [`useForgotPassword`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useForgotPassword.ts) / [`useResetPassword`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useResetPassword.ts) | forgot-password / reset-password pages | Ask for a reset link; choose a password from a reset or welcome link |
   | [`useEmailLink`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useEmailLink.ts) | verify-email / confirm-email pages | Uses a one-click link from an email once, when the page opens |
   | [`useSettingsPage`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useSettingsPage.ts) | `settings/page.tsx` | Profile, resend verification, change email, notification switches (each saves at once) |
   | [`useNotificationList`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useNotificationList.ts) | `notifications/page.tsx`, `NotificationBellContainer` | A user's notifications with "Load more", marking them as read |
   | [`useUnreadNotificationCount`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useUnreadNotificationCount.ts) | `NotificationBellContainer` | The number on the bell, checked every 20 seconds while the tab is visible. Announces new notifications |
   | [`useNotificationPopup`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useNotificationPopup.ts) | `NotificationBellContainer` | Pops up notifications as they arrive |
   | [`useCourseMute`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useCourseMute.ts) | Each role's `courses/[courseId]/page.tsx` | Whether the user muted the course, and the switch for it |
   | [`useChangePassword`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useChangePassword.ts) | `settings/page.tsx` | Change password form: checks the new password matches, saves it, shows the result |
   | [`useAdminEmailPage`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useAdminEmailPage.ts) | `teacher/email/page.tsx` (platform admins) | Mail server form and save, test send, previews of every email |
   | [`useSendFeedbackForm`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useSendFeedbackForm.ts) | `feedback/page.tsx` | Type and message of feedback about StepLadder, and sending it |
   | [`useAdminUserFeedbackPage`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useAdminUserFeedbackPage.ts) | `admin/feedback/page.tsx` (platform admins and viewers) | Pages through the feedback users sent, by type; deletes one and loads the page again |
   | [`useRequireUserFeedback`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useRequireUserFeedback.ts) | `feedback/layout.tsx`, `admin/feedback/layout.tsx` | Sends visitors to not-found unless the server has `USER_FEEDBACK_ENABLED=true` |
   | [`useAdminPerformancePage`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useAdminPerformancePage.ts) | `teacher/performance/page.tsx` (platform admins and viewers) | Time range and endpoint in the URL; response times, endpoints, slowest requests and server load |
   | [`useAssignmentAnalytics` / `useStepAnalytics` / `useCourseAnalytics`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useAnalytics.ts) | the analytics page of that scope | Loads its numbers; the assignment's also pages the timeline and exports the CSV (see [Analytics.md](Analytics.md)) |
   | [`useStepActivity`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/lib/hooks/useStepActivity.ts) | student assignment page | Reports active time on the open step once a minute |

   Hooks aren't only for code shared between roles. Any container logic big enough to crowd a page or modal container (forms, the app shell) may live in a hook, as long as the hook doesn't branch on role.

   Example composition in a container:
   ```tsx
   // teacher/courses/[courseId]/assignments/[assignmentId]/page.tsx
   const { assignment, steps, setSteps, loading, expandedStepIds, toggleStep, expandStep, reload } =
     useAssignmentSteps(assignmentId);
   const submission = useStepSubmissions(assignmentId, assignment, setSteps, reload);
   const editing = useStepEditing(setSteps, expandStep);

   return <TeacherAssignmentView ... submission={submission} isEditMode={editing.isEditMode} ... />;
   ```

---

## 5. Loading a Page Quickly

What makes a page slow is mostly how many requests wait for another to finish: each one adds a full round trip, which localhost hides. To see it, load the page with network throttling on.

- **Ask for everything at once.** Start independent requests together (`Promise.all`), and set state for the header separately if it's ready sooner.
- **One request per page, not per row or course.** Pages over all of a teacher's courses read one summary from `server/src/teacher-overview/`. Add to it, or to a similar endpoint, instead of looping over courses.
- **Watch the number of requests.** Without HTTP/2, browsers send six at a time to a server and the rest queue.
- **Reads used all over the app are shared.** `getProfile` and `getCourses` read from one request for the whole sidebar (`client/src/lib/api/app-shell.api.ts`), and `getCourseById` and `getAssignmentById` are wrapped in `sharedRequest` (`sharedRequest.ts`). Call them wherever they're needed: calls made together share one request, and the answer is reused for 30 seconds. Any change sent through the API client clears it. Don't modify what they return.
- **Access checks don't hold up the page.** Route guards return an `AccessStatus` for `GuardedContent`, which shows the page's skeletons while the check runs and makes it usable once it passes. The API is what protects the data.
- **Pages that only redirect decide on the server** (`client/src/lib/server/serverLookup.ts`), and fall back to the browser when the access token has expired.
- **Link to signed-in pages with `AppLink`** (`components/app-link/`), not `next/link`. Next loads the page's code once the link is on screen, and `prefetchPageData` (`client/src/lib/prefetchPageData.ts`) starts the page's requests when the pointer or keyboard focus rests on it. Keep a plain `Link` for addresses that redirect by the user's data (`/courses`, `/dashboard`, `/courses/:id`, `/assignments/:id`), because Next would reuse the old answer.
- **When you change what a prefetched page requests, change `prefetchPageData` too.** The arguments must match the page's, or the request is made twice; `prefetchPageData.test.tsx` checks this. To add a page, wrap its reads in `prefetchable`. An answer fetched ahead is used once and within 10 seconds. Leave out pages that show work as it happens, like grading runs.
- **Import rich text from `components/rich-text`**, not from `@tiptap/*`, so the editor library loads only when it's shown.

---

## 6. Reference Examples

### Course Views

See the Course Views implementation for the standard implementation:

- **Component Module**: [`client/src/app/components/course/`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/course/)
  - [`types.ts`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/course/types.ts): Data types (`TeacherAssignmentItem`, `StudentAssignmentItem`, `TaAssignmentItem`, `TeacherCourseStats`) and formatting helpers (`formatDueDate`, `formatSequenceSubtitle`).
  - [`TeacherCourseView.tsx`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/course/TeacherCourseView.tsx): Renders teacher stats (students count, needs grading count), create assignment card, publish toggles, and edit actions.
  - [`StudentCourseView.tsx`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/course/StudentCourseView.tsx): Renders assignments with student progress bar and status labels.
  - [`TaCourseView.tsx`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/course/TaCourseView.tsx): Renders course header, needs-grading count, and assignment submission inspection links.
- **Page Containers**:
  - [`teacher/courses/[courseId]/page.tsx`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/(app)/teacher/courses/[courseId]/page.tsx): Loads course, members, and ungraded count; does not call `getStepProgress`.
  - [`student/courses/[courseId]/page.tsx`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/(app)/student/courses/[courseId]/page.tsx): Loads assignments and student step progress; does not call `getCourseMembers` or `getSubmissions`.
  - [`ta/courses/[courseId]/page.tsx`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/(app)/ta/courses/[courseId]/page.tsx): Loads course, needs-grading count, and assignments; does not call `getStepProgress`.

### Assignment Views (shared presenters + shared hooks)

- **Component Module**: [`client/src/app/components/assignment/`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/assignment/)
  - Shared presenters: `AssignmentHeader`, `TeacherAssignmentControls`, `StepsListParts`, `StepCard` (plus `StepGradeButton` / `StepEditButton`), `StepEditForm`, `StepInstructions`, `StepSubmissionArea`.
  - Role views: `TeacherAssignmentView` (publish, edit mode, add step, grade), `TaAssignmentView` (grade), `StudentAssignmentView`.
- **Page Containers**: the teacher, TA, and student `assignments/[assignmentId]/page.tsx` pages compose `useAssignmentSteps` and `useStepSubmissions`. The teacher page adds `useStepEditing`, publishing, and the `CreateStepModal` slot. Roles come from the route, not from the user's profile.

### Other Examples

- **Step grading**: [`components/grading/`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/grading/). A single `StepGradingView` is shared by the teacher and TA grading pages through `useStepGrading`.
- **Dashboard**: [`components/dashboard/`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/dashboard/). A single `DashboardView`; each dashboard page has its own loader.
- **Course students**: [`components/students/`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/students/). `TeacherStudentsView` receives `AddStudentsModal` as a slot.

---

## 7. Long Lists and Select Boxes

Decide how a list grows before rendering it with `.map()`:

| The list | Do this |
|---|---|
| Grows without limit (submissions, runs, logs, accounts) | Page it on the server. Use a cursor and "Load more" for a feed people work through, or page numbers for a table (`PageQueryDto` / `pageOf` on the server). |
| Bounded, but can be long on screen (a roster, a teacher's assignments) | Load it once and page it in the presenter with `usePagedList` and `Pager` from `components/pager/`. Totals and stats still use the whole list. |
| A few rows with the odd long one | Show the first few and a "Show all" button (`ShowMore`). |
| A select box that can pass about 10 options | `SearchableSelect`. It draws at most 50 matches and asks for more typing. |
| A select box over everything on the platform | Search on the server as the user types (see `useAddStudents`). |

- `usePagedList` is UI-only state, so presenters may use it. Pass the search and filters as `resetKey` so changing them goes back to page 1.
- Don't make one request per row. Add an endpoint that returns the summary for all of them (see `GET /assignments/progress`).

---

## 8. Errors

Every API wrapper answers with an `ApiResponse`; it doesn't throw. `customFetch` gives each failure a `{ statusCode, message }` body, whoever sent it (the API, the reverse proxy, or nobody), and `getApiErrorMessage` replaces messages that only name the status ("Internal server error", "Unauthorized") with the wrapper's fallback and what the user can do. So write fallbacks that say what failed: `'Could not load jobs'`.

Where an error shows depends on what failed:

| What failed | Do this |
|---|---|
| Loading what the page is about | `LoadError` (`components/load-error/`) where the content would be, with `onRetry`. Never fall through to the empty state: "No courses yet" is wrong when the request failed. |
| Refreshing data that is already on screen (polling) | Keep the data and call `useErrorSnackbar(key, message)`. It goes away when a refresh works. |
| Something the user did (delete, re-run, upload, save) | `actionErrors(key).show(message)` from `lib/notifications.ts`: a snackbar that stays until it's dismissed (past three, older ones fold away). Call `.clear()` when the action starts, so a retry that works takes it away. |
| A field, or a form in a dialog | Next to the field or the submit button, as before. |
| One number or panel out of many | A dash or "could not be loaded" in its place. Never 0. |

- It worked, and nothing else on the page shows that: `notifySuccess(message)`, which goes away by itself. `notifyArrival` is only for the in-app notifications under the bell.
- Don't add red cards at the top of a page or `window.alert`. The `callout` styles are for the state of a thing (this build failed, this config is shared), not for a request that failed.
- `required(res)` unwraps a reply a loader can't do without, and `loadErrorMessage(err)` is what to show when it throws. See `student/dashboard/page.tsx`.
- Only offer "Try again" when it can help: `isTemporaryFailure(code)`. `isRefused(code)` (400, 403, 404) means the API answered "not for you"; anything else must not send the user to not-found.
- An ended session shows one snackbar with a link to sign in (`SnackbarHost`), so pages don't handle 401.
- Links to the API's files are checked before the browser follows them (`useApiFileLinks`), so plain `<a href>` is fine.
- `error.tsx` catches a page that throws while rendering. In tests, `renderWithSnackbars` (`src/test/snackbars.tsx`) renders the snackbars too.

---

## 9. Loading States

A view that is loading shows its own layout with skeletons in it (`components/skeleton/`), so nothing jumps when the data arrives. Don't show "Loading..." text, a dash, `0` or an empty state for something that isn't known yet.

| What is loading | Do this |
|---|---|
| One number or line of text | `<LoadingText loading={loading} width="12ch">{value}</LoadingText>` inside the element that styles the value. |
| Rows of a `<table>` | Keep the real headings and put `SkeletonTableRows` in the `<tbody>`. |
| Cards, lists and panels | A `<Thing>Skeleton` component next to the view, built from `Skeleton` and **the view's own CSS classes**, wrapped in a `SkeletonRegion` whose label screen readers get. |
| A whole detail page | `DetailPageSkeleton` (`grading-runs/`) or `ConfigPageSkeleton` (`grader-configs/`). |
| A button that is busy, or "Load more" | Text on the button, as before. |

- A text `Skeleton` takes the line height of the element around it. Put it inside the real `<p>` or `<span>`, never in place of it.
- Keep what doesn't depend on the data (titles, labels, filters, links) on screen while loading.
- Only the first load shows skeletons. Loading again with data already on screen keeps the data: `const isFirstLoad = loading && rows.length === 0`.
- Give lists the class from `useRevealClass(loading)`, called in the component that stays mounted while `loading` changes. The content fades in only if its skeleton was on screen, so data that was fetched ahead appears without an animation. `LoadingText` does this itself. Give rows `style={skeletonOrder(index)}` so the animation steps down the list.
- Placeholders, card outlines included, stay invisible for the first 80ms. Put them in a `SkeletonRegion` (or `SkeletonTableRows`) to get this, or add `skeletonHeldClass` to one outside them.
- When a section appears only for some data, leave its skeleton out unless most people will see it.
- Add a new page to `client/src/lib/prefetchPageData.ts` and to its test, and link to it with `AppLink` (with `isRow` in long tables). Then resting the pointer on the link loads its data, and `SettleBeforePaint` shows it in the page's first frame. A page that shows work as it happens also asks again right after it opens when `isFetchedAhead(res)`, and keeps itself up to date (`pollWhileVisible`).
- To check a page, hold its requests back (network throttling) and compare it before and after they answer.
