# Integration Inventory: Landing Page

Step 1 audit for the landing page redesign (contract: [CLAUDE.md](CLAUDE.md)).
Static read of the code only. No source files were edited and no endpoints were called.

**Audited branch:** `shinny-ui` at `60e5516`

## Summary

Original audit: the landing page made **no backend calls** and had no forms, mutations, tiptap
editor, analytics, or session handling.

After the redesign (`redesign/landing`), its only backend call is `POST /api/auth/logout`, when a
signed-in visitor clicks "Log out". Page load still makes no API calls. Sections 1 to 8 describe
the original page; sections 3 and 10 to 13 cover the changes.

### Files in scope

`client/src/landing` and `src/page.tsx` do not exist. The audit used these paths instead:

| File | Role | Boundary |
|---|---|---|
| `src/app/page.tsx` | Route `/`, page markup and copy | Server component |
| `src/app/landing/landing.module.css` | Page styles | n/a |
| `src/app/landing/CubeLinesCanvas.tsx` | Animated hero background | `'use client'` |
| `src/app/landing/CubeLinesCanvas.module.css` | Canvas styles | n/a |
| `src/app/components/header/header.tsx` | Nav, **shared with login and register** | Server by default, no directive |
| `src/app/components/header/header.module.css` | Nav styles, **shared** | n/a |

Rendered around the page, but not part of it: `src/app/layout.tsx`, `src/app/ThemeScript.tsx`,
`src/app/fonts.ts`, `src/app/globals.css`, `src/proxy.ts`.

## 1. openapi-fetch calls

**None on this page.** The import tree of `page.tsx` is `Header`, `CubeLinesCanvas`, and CSS
modules. It never reaches `src/lib/api/client-settings/client.ts`, so the CSRF and token
refresh logic does not run here either.

In production, `next/link` may prefetch `/register` and `/login` when the links are visible.
Those requests go to the Next.js server, not the NestJS API.

### Downstream calls (not called from this page)

These sit behind the header links. Listed so the links stay pointed at working flows.

| Reached through | Method | Path | Body | Called from | On success |
|---|---|---|---|---|---|
| `/login` | POST | `/api/auth/login` | `{ email, password }` | `login()` in `src/lib/api/auth.api.ts:8`, via `useLogin` | `window.location.href = "/dashboard"` |
| `/register` | POST | `/api/auth/register` | `{ email, password, firstName, lastName }` | `register()` in `src/lib/api/auth.api.ts:87`, via `useRegister` | Logs in, then `/dashboard`, or `/login` if that login fails |

## 2. Forms, submit handlers, mutation hooks

**None on this page.** No `<form>`, `onSubmit`, `useMutation`, or `useQuery`. The login and
register forms live on their own routes and are out of scope.

## 3. Interactive elements

| Element | Location | Action | Endpoint | Confirmed by me |
|---|---|---|---|---|
| "StepLadder" logo link | `header.tsx:14` | Navigates to `/` | None found | yes |
| "Create account" link | `header.tsx:19` | Navigates to `/register` | None directly; destination uses `POST /api/auth/register` | yes |
| "Log In" link | `header.tsx:22` | Navigates to `/login` | None directly; destination uses `POST /api/auth/login` | yes |
| Hero canvas pointer and touch tracking | `CubeLinesCanvas.tsx:48-69` | Tilts the animation only | None found | yes |

The three feature cards in `page.tsx:23-43` are static text with a CSS hover effect, and
the page has no buttons or menus.

### Planned elements (from review, not built)

| Element | Shown to | Action | Endpoint | Confirmed by me |
|---|---|---|---|---|
| "My Account" button with profile icon | Signed-in visitors, replacing "Create account" | Navigates to `/dashboard` | None directly; `/dashboard` uses `GET /api/auth/profile` | yes |
| "Log out" button | Signed-in visitors, replacing "Log In" | Logs out, then reloads `/` | `POST /api/auth/logout` through `logout()` in `auth.api.ts:29`, no body | yes |
| Sign-in check for the header | All visitors to `/` | `page.tsx` reads the auth cookies on the server and chooses the nav | None | yes |
| Theme toggle | All visitors to `/` | Existing `ThemeToggle`, restyled only | None; uses `data-theme` and `localStorage["theme"]` | yes |
| Header "Get started" (was "Create account"), "Log in" | Signed-out visitors | Navigates to `/register`, `/login` | None directly | no |
| Hero and final "Create an account" | Signed-out visitors | Navigates to `/register` | None directly | no |
| Hero and final "Go to dashboard" | Signed-in visitors | Navigates to `/dashboard` | None directly | no |
| Final "Already have an account? Log in" | Signed-out visitors | Navigates to `/login` | None directly | no |
| FAQ accordion | All visitors | Native `<details>`, no script | None | no |

As built, the "Log out" handler is `useLogout` (`src/lib/hooks/useLogout.ts`), called from
`src/app/SignedInNavContainer.tsx`. The form of "Sign-in check" is `page.tsx` passing `isSignedIn`
to `LandingView` and the container as a `signedInNav` slot to `Header`.

## 4. Tiptap

**Not used on this page.** Tiptap is imported only in `src/app/components/rich-text/`
(`RichTextEditor.tsx`, `RichTextViewer.tsx`, `EditorToolbar.tsx`, `index.ts`). Nothing in the
landing tree imports them, so extensions, content format, and change handlers do not apply.

## 5. Env vars, auth, redirects, analytics

| Item | Finding |
|---|---|
| Env vars read by the page | None. `NEXT_PUBLIC_API_URL` (`client.ts:6`) and `NEXT_PUBLIC_APP_VERSION` (`(app)/layout.tsx:33`) are read elsewhere |
| Auth or session on the page | None. It renders the same for signed-in and signed-out visitors, so signed-in users also see "Log In" |
| Route protection | `/` is on the exact-match public list at `proxy.ts:8` |
| Redirects away from `/` | None |
| Redirects and links **to** `/` | Logout (`useAppShellData.ts:72`), not-found link (`not-found/page.tsx:9`), logo link. **The `/` route must stay** |
| Link targets that must stay public | `/login` and `/register`, both on the `proxy.ts:8` list |
| Analytics or tracking | None anywhere in `client/src` |
| Metadata | `title` and `description` come from `layout.tsx:6`. The page sets none of its own |

## 6. DOM hooks

| Hook | Location | Used by anything? |
|---|---|---|
| `id="hero-headline"` | `page.tsx:13` | No references found in `client/src` |
| `id="features"` | `page.tsx:21` | No references found in `client/src`; could be an in-page anchor target |
| `data-theme` on `<html>` | `layout.tsx:19` | **Yes:** `ThemeScript`, `ThemeToggle`, and every theme rule in `globals.css` |
| `localStorage["theme"]` | `ThemeScript.tsx:16` | **Yes:** sets the theme before paint |
| `canvasRef` on `<canvas>` | `CubeLinesCanvas.tsx:283` | **Yes:** the animation depends on it |
| `Header` prop `variant` (`default`, `transparent`, `auth`) | `header.tsx:5` | **Yes:** the page uses `transparent`; login and register use `auth` |

The page has no form field names, input validation, or `data-testid`. There are no
`data-testid` attributes anywhere in `client/src`, and the client has no test files.

## 7. Server and client boundaries

| Component | Boundary | Keep as is |
|---|---|---|
| `page.tsx` | Server | Must not gain hooks or browser APIs without a new client child |
| `CubeLinesCanvas.tsx` | Client | Uses `useEffect`, `window`, and `document` |
| `header.tsx` | No directive | Rendered from server (`page.tsx`) and client (`LoginView`, `RegisterView`) trees, so it must work in both |
| `ThemeScript.tsx` | Client | Injected through `useServerInsertedHTML`; `layout.tsx` also needs `suppressHydrationWarning` |

## 8. Risks found for later steps

These do not change any endpoint, but they could break something during the redesign.
Section 10 records which ones the first review settled.

1. **Header changes reach other pages.** `LoginView.tsx:26` and `RegisterView.tsx:32` render
   the same `Header` with `variant="auth"`, and the `.logo` and `.transparent` styles apply there.
2. **A global `--border` token would change the not-found page.** `not-found.module.css:27`
   and `header.module.css:2` use `var(--border)`, which is undefined today. Defining it on
   `:root`, as the CLAUDE.md sample does, would make those borders appear. Scoping the palette
   to a landing wrapper avoids this.
3. **The theme mechanism is `[data-theme]`, not `prefers-color-scheme`.** The CLAUDE.md sample
   uses the media query; its note says to match the site, which means `[data-theme="dark"]`.
4. **The existing theme tokens differ from the new palette.** `globals.css` has, for example,
   `--color-bg: #F8F6F4` in light mode, against the palette's `#FAF7F2`. Editing those values
   would restyle the whole app.
5. **Visitors to `/` can't switch themes.** The default is dark, and `ThemeToggle` appears only
   in `AppShell`. Light mode shows only if `localStorage.theme` is already `light`.
6. **The canvas is white-only.** It draws with `rgba(255, 255, 255, ...)` throughout, so the
   lines would be nearly invisible on the light background. It also sizes itself from the
   window rather than its container.
7. **Hard-coded colors to replace:** `landing.module.css` (including a cyan hover border) and
   `header.module.css` (`.logo`, `.createAccountBtn`, `.loginLink`).

Two CSS files look unused: `src/app/page.module.css` and `src/app/login/login.module.css`
have no importers.

## 9. CLAUDE.md unknowns detected from the repo

CLAUDE.md was **not edited**. Proposed values for review:

| Placeholder | Detected value | Source |
|---|---|---|
| Page path | `client/src/app/page.tsx` and `client/src/app/landing/` | File tree |
| Styling | CSS Modules plus global CSS variables; MUI and Emotion are installed; no Tailwind | `package.json`, source |
| Package manager | Yarn 4.12.0 | `packageManager` field |
| Dev / Build / Lint | `yarn dev` / `yarn build` / `yarn lint` | `client/package.json` |
| Typecheck | **No script.** `yarn tsc --noEmit` would be the equivalent | `client/package.json` |
| Tests | **No test script or test files in the client** | `client/package.json`, file tree |
| Backend directory | `server/` | Repo root |
| API client | `client/src/lib/api/client-settings/client.ts` | `createClient` call |
| Generated schema | `client/src/lib/api/client-settings/schema.d.ts` (`yarn openapi:generate`) | `client/package.json` |
| `app/api/**` route handlers | None in the client | File tree |
| Service files | `client/src/lib/api/*.api.ts` | File tree |
| API-wrapping hooks | `client/src/lib/hooks/*` | File tree |
| `.env*` | None in `client/`; the pattern is gitignored | `.gitignore`, file tree |
| `middleware.ts` | Named `client/src/proxy.ts` in this Next.js version | File tree |
| Auth config | `proxy.ts` reads the `access_token` and `refresh_token` cookies; `client.ts` adds the CSRF header and retries after a token refresh | Source |
| Endpoints used by this page | **None.** The sample rows do not exist in the client | Search |
| Request contract, headers | Not applicable to this page | Section 1 |
| DOM hooks (`email`, `message`, `#signup-form`) | Samples only; see section 6 | Search |
| Redirect after success (`/thank-you`) | Sample only; no such route | Search |
| Analytics / page env vars | None | Section 5 |
| Dark-mode mechanism | `data-theme` on `<html>`, stored in `localStorage["theme"]`, default dark | Source |
| Fonts in use | Poppins (`--font-body`), Momo Signature (`--font-logo`), Roboto Mono (`--font-mono`) | `fonts.ts` |
| Backend scope | Nothing in the landing tree imports from `server/` | Imports |

CLAUDE.md now defines brand tone, fonts, and the hero background. Its reference links and
target design image are still placeholders.

## 10. Review decisions (round 1)

| # | Topic | Decision |
|---|---|---|
| 1 | Confirm the four existing rows in section 3 | **Not answered yet;** the rows stay "no" |
| 2 | Target paths | Confirmed: `client/src/app/landing/` and `client/src/app/page.tsx` |
| 3 | Restyle shared `Header` | Yes. Login and register will get a matching redesign later |
| 4 | Palette scope | New palette is the base for the whole app and rolls out to other pages after this redesign |
| 5 | Theme toggle on landing | Yes |
| 6 | Signed-in nav | Replace with a "My Account" button with profile icon and a "Log out" button |
| 7 | Verification | `yarn tsc --noEmit` is fine and no new tests are needed; browser testing is required after changes, including mobile |

Updates to CLAUDE.md settled risk 3 (`data-theme` is now specified) and risk 6 (the hero uses
`--bg` in each theme, and the canvas reads theme-aware line and marker colors).

## 11. Review decisions (round 2)

| Topic | Decision |
|---|---|
| "My Account" destination | `/dashboard` |
| Sign-in check | `page.tsx` reads the cookies with `cookies()`, using the presence check at `proxy.ts:16-18` |
| Logout | New client component calls the existing `logout()`, then `window.location.href = "/"`, matching `useAppShellData.ts:68-73` |
| Browser testing | No backend calls. A dummy cookie in the test browser shows the signed-in nav. The user clicks "Log out" once against their local backend and reports the result |
| Tokens | CLAUDE.md `:root` block goes in `globals.css`; existing `--color-*` values stay until each page migrates. Accepted side effects: the border at `not-found.module.css:27` appears, and `color-scheme` changes native scrollbars and controls on every page |
| Default theme | Stays dark for first-time visitors (`layout.tsx:19`, `ThemeScript.tsx:20`), although CLAUDE.md describes light as the default |

### Known limitation: sign-in check (accepted for now)

The landing page checks only whether an auth cookie exists; it does not validate it. A visitor
with an expired or invalid cookie sees "My Account" and "Log out" until a later API call clears
the cookie. `/` is also dynamically rendered as a result. Revisit this if the header needs to
be exact.

## 12. Review decisions (round 3)

| Topic | Decision |
|---|---|
| Four original rows in section 3 | Confirmed |
| Step outlines | Separate decorative SVG in the hero (`HeroSteps.tsx`); canvas geometry unchanged |
| Light-mode lines | Full `--hero-line` opacity in light mode; dark-mode opacities unchanged |
| Fonts | Global now: Poppins, DM Sans, IBM Plex Mono, Hammersmith One. This changes text on every page |
| Hero call to action | Yes, with signed-out and signed-in versions |
| Target design | Two images (dark and light) supplied by the user; they replace the simpler planned sections |

## 13. Open items after implementation

1. **Log out:** confirmed working by the user against the local backend.
2. **Signed-in app pages:** not opened, because they call the API. The global fonts, sidebar
   wordmark, and restyled theme toggle there are unchecked.
3. **Privacy and Terms:** shown in the target footer as plain text. No such routes exist, so they are not links.
4. **Where the target differs from CLAUDE.md** (built to the target image):
   - The hero is left-aligned, not centered.
   - The wordmark text uses `--text` and only its stair icon is lavender. CLAUDE.md asks for a
     lavender wordmark, which also conflicts with its no-lavender-text-on-light rule.
   - The nav bar shares the page background rather than `--surface`.
5. **Canvas removed at the user's request:** `CubeLinesCanvas.tsx` and its CSS are deleted, and
   the hero art is now the static SVG in `HeroSteps.tsx`. This supersedes the canvas rules in
   CLAUDE.md, the canvas rows in sections 3, 6, and 7, and the canvas check in its verification list.
6. **FAQ answers:** the target shows only the first. The other three were written from the code,
   including that educator accounts are created by an administrator (self-signup calls
   `AuthController_registerStudent`).
7. **320px width:** "Log out" wraps to its own row. No overflow.
8. **Reference links in CLAUDE.md** remain placeholders.

---

# Part 2: Student Dashboard

Step 1 audit for `/student/dashboard`. Static read only: no source edits and no requests.
Audited on `shinny-ui` at `09920f8`, against the two mockups (dark and light).

## D1. Files in scope

| File | Role | Shared with | Boundary |
|---|---|---|---|
| `src/app/(app)/student/dashboard/page.tsx` | Container | Student and TA accounts | Client |
| `src/app/components/dashboard/DashboardView.tsx` | Presenter | **Teacher dashboard** | Inherits client |
| `src/app/components/dashboard/types.ts` | Mappers, placeholders | Teacher dashboard | n/a |
| `src/app/(app)/dashboard/dashboard.module.css` | Styles | **Teacher and admin dashboards** | n/a |
| `src/app/(app)/layout.tsx` | Shell container | **Every signed-in page** | Client |
| `src/app/components/app-shell/AppShell.tsx` | Sidebar, header | **Every signed-in page** | Client |
| `src/app/(app)/layout.module.css` | Shell styles | **Every signed-in page** | n/a |
| `src/app/components/ThemeToggle.tsx` | Theme switch | Landing header | Client |

`DashboardLinesCanvas.tsx` has no importers. Nothing here uses tiptap.

## D2. API calls when the page loads (all GET)

| Method | Path | Params | Called from | Used for |
|---|---|---|---|---|
| GET | `/api/auth/profile` | none | `useAppShellData.ts:32` | Sidebar name, roles |
| GET | `/api/auth/profile` | none | `useGreetingName.ts:22` | Greeting |
| GET | `/api/courses` | none | `useAppShellData.ts:43` | Sidebar courses |
| GET | `/api/courses` | none | `student/dashboard/page.tsx:37` | Course cards |
| GET | `/api/assignments` | none | `student/dashboard/page.tsx:50` | "Continue working", first item only |
| GET | `/api/submissions` | none | `student/dashboard/page.tsx:68` | "Recent submissions", first item only |

All go through the existing client, which includes credentials and retries once after a token
refresh on a 401. `/student` is limited to `STUDENT` accounts in `routeAccess.ts:21`.

## D3. Interactive elements

| Element | Location | Action | Endpoint | Confirmed by me |
|---|---|---|---|---|
| Course card | `DashboardView.tsx:64` | `/{role}/courses/{id}`; role can be student or TA | None directly | no |
| "Continue working" card | `DashboardView.tsx:93` | Opens the assignment | None directly | no |
| "Recent submissions" card | `DashboardView.tsx:130` | Opens an assignment; **hard-coded to course 1, assignment 1** | None directly | no |
| Logo, breadcrumb, sidebar links | `AppShell.tsx` | Navigation, varies by role | None directly | no |
| Courses expand button | `AppShell.tsx:398` | Local state | None | no |
| Mobile menu, scrim | `AppShell.tsx:105,329` | Local state | None | no |
| Theme toggle | `AppShell.tsx:451` | `data-theme`, `localStorage["theme"]` | None | no |
| User button (change name) | `AppShell.tsx:455` | Opens `EditProfileModalContainer` | `PATCH /api/auth/profile` | no |
| Log out button | `AppShell.tsx:468` | Logs out, goes to `/` | `POST /api/auth/logout` | no |

Hooks that must survive: `courses-updated` and `profile-updated` window events,
`aria-label` and `aria-expanded` on shell controls, and the staff-only links
(`AppShell.tsx:69-88`). There are no forms on the page, no `data-testid`, and no analytics.
`NEXT_PUBLIC_APP_VERSION` is read in `(app)/layout.tsx:33` and shown in the sidebar.

## D4. Mockup compared with available data

| Mockup element | Available today? | Notes |
|---|---|---|
| Greeting, date | Yes | `useGreetingName`, browser clock |
| Course title, enrolled count, link | Yes | `/api/courses` |
| Course code ("CS 101") | **Partly** | Only `sequence_number` (for example 465) or semester and year |
| Teacher name | **No** | The response has only `teacher_id` |
| Assignment title, course, due date | Yes | `/api/assignments`; `due_date` is optional and unsorted |
| "In progress" / "Not started" | **Needs a call new to this page** | `GET /api/steps/progress/{assignmentId}`, once per assignment; the course page already does this |
| Calendar, deadline markers | Yes | Browser dates plus `due_date` |
| "On the ladder" | Yes | Same assignment list |
| Feedback card | **Via progress call** | `/api/submissions` has no assignment title and no ordering; progress attempts have `feedbackHtml`, `gradedBy`, `submittedAt` |
| Feedback quote | Yes, with care | `feedbackHtml` is HTML and must be sanitized or reduced to text |
| "View all" | **No destination** | No all-assignments page exists |
| Course icons | Decorative | No data behind them |

## D5. Existing behavior that is wrong today

- "Recent submissions" links to course 1, assignment 1 for every submission (`types.ts:120-122`).
- "Assignment 1" placeholders appear while loading, and stay if there are no submissions.
- "Continue working" always shows "Step 1" and 0% (`types.ts:98-99`).
- Both panels use `data[0]` from unsorted responses, so neither is reliably current.

## D6. Open questions

1. Confirm the "no" rows in D3.
2. Build a new `StudentDashboardView` and leave `DashboardView` for teachers? Recommended: yes.
3. The shell serves every signed-in page. Restyle it for all roles now, keeping every link?
   Recommended: yes.
4. The mockup shows no Log out button or version. Put Log out and change name in a menu on the
   user row's chevron, and keep the version in that menu? Recommended: yes.
5. No teacher name or course prefix exists, and the backend is out of scope. Show the existing
   sequence or term text and omit the teacher line? Recommended: yes.
6. Approve `GET /api/steps/progress/{assignmentId}` per assignment on this page? Recommended: yes.
7. "View all" has no destination. Link it to `/student/courses`? Recommended: yes.
8. The mockups differ: "Continue Loops & logic →" against "Let's take your next step.", and
   "Fresh feedback" against "Feedback". Recommended: the Continue link when there is a next
   assignment, otherwise the sentence; "Feedback on" in both themes.
9. Remove "Continue working" and "Recent submissions", which the mockup replaces, and use real
   empty states? Recommended: yes.
10. Which assignments appear in "Upcoming"? Recommended: unfinished ones, soonest due first, with
    overdue items first using the site's existing overdue color, and undated ones last.
11. May browser testing call the local backend with GET requests, signed in as a seeded student?
    Recommended: yes, with no create, update, delete, or submit actions.

## D7. Review decisions and result

The user accepted the recommendations for questions 2 to 11. Question 1 was not answered, so
the D3 rows stay "no"; their handlers and destinations were kept as they were.

Built on `redesign/student-dashboard`:

| Change | Detail |
|---|---|
| Student view | `StudentDashboardView.tsx`, `StudentDashboardCalendar.tsx`; `DashboardView` is unchanged for teachers |
| Page calls | Adds `GET /api/steps/progress/{assignmentId}` per student-role assignment; removes `GET /api/submissions` |
| Shell | Restyled for all roles; "Dashboard" is now "Overview" and "Courses" is now "My courses" |
| Log out, change name | Moved into the account menu; same `onLogout` and `onEditProfile` callbacks |
| App version | Moved into the account menu |
| Theme toggle | New `segmented` display in the sidebar; same logic and storage |

### Open items

1. **Log out and Change name:** confirmed working by the user against the local backend.
2. **Teacher, TA, and admin shells** were not opened in the browser.
3. **Dark-mode text on tint** uses `--text` instead of lavender, because lavender on `--tint` is
   4.45:1, just under AA. Icons stay lavender.
4. **Lint:** `ThemeToggle.tsx:16` has an existing `set-state-in-effect` error, left as is because
   CLAUDE.md freezes the toggle's logic.
5. **Other pages** keep their old `--color-*` styling inside the new shell until they are redesigned.

---

# Part 3: Teacher Dashboard

Step 1 audit for `/teacher/dashboard`. Static read only: no source edits and no requests.
Audited on `redesign/student-dashboard` at `02e2b03`, against the two mockups. Where they differ,
the **light mockup is the reference**, per the user.

## T1. Files in scope

| File | Role | Notes |
|---|---|---|
| `src/app/(app)/teacher/dashboard/page.tsx` | Container | Client |
| `src/app/(app)/teacher/dashboard/CreateCourseModalContainer.tsx` | Modal container | Keep as is |
| `src/app/components/dashboard/DashboardView.tsx` | Presenter | Only the teacher page still uses it |
| `src/app/components/dashboard/AddCourseLink.tsx` | "Add Course" button | Teacher only |
| `src/app/components/dashboard/StudentDashboardCalendar.tsx` | Calendar | Would be shared with the student page |
| `src/app/components/app-shell/AppShell.tsx` | Sidebar, top bar | Mockup adds nav items and a top-right pill |

Nothing here uses tiptap. There is no `data-testid` and no analytics.

## T2. API calls when the page loads today (all GET)

| Method | Path | Params | Called from | Used for |
|---|---|---|---|---|
| GET | `/api/auth/profile` | none | `useAppShellData.ts:32`, `useGreetingName.ts:22` | Shell, greeting |
| GET | `/api/courses` | none | `useAppShellData.ts:43`, `teacher/dashboard/page.tsx:40` | Sidebar, course cards |
| GET | `/api/assignments` | none | `teacher/dashboard/page.tsx:53` | "Continue working", first item only |
| GET | `/api/submissions` | none | `teacher/dashboard/page.tsx:71` | "Recent submissions", first item only |

## T3. Interactive elements

| Element | Location | Action | Endpoint | Confirmed by me |
|---|---|---|---|---|
| "Add Course" | `AddCourseLink.tsx:16` | Opens `CreateCourseModal`; on success, `reloadKey` refetches | `POST /api/courses` via `useCreateCourseForm` | no |
| Course card | `DashboardView.tsx:64` | `/{role}/courses/{id}` | None directly | no |
| "Continue working" card | `DashboardView.tsx:93` | Opens an assignment | None directly | no |
| "Recent submissions" card | `DashboardView.tsx:130` | **Hard-coded to course 1, assignment 1** | None directly | no |

Shell elements are listed in D3 and behave the same for teachers.

## T4. Light mockup compared with available data

| Mockup element | Available today? | Source or gap |
|---|---|---|
| Greeting, date | Yes | Same as student |
| Enrolled students | Yes, one call per course | `GET /api/courses/{id}/member`, role `STUDENT` |
| Requires grading, welcome sentence | Yes, several calls | `GET /api/submissions` plus `GET /api/steps?assignmentId=` per assignment, through the existing `calculateCourseNeedsGradingCount` |
| Active assignments, "1 deadline today" | Yes | `/api/assignments`, `visableToStudents`, `due_date` |
| Grading runs stat | Yes | `GET /api/grading-runs/summary` gives per-run counts: queued, running, graded, error, total |
| "View students", "View assignments" | **No all-course page** | Student lists exist per course; `/teacher/courses` redirects to the first course |
| Create course | Yes | Existing modal |
| Course card student and assignment counts | Yes | Same calls as the stats |
| Course code ("CS 101") | **Partly** | Sequence number or term only |
| Assignment title, course, due date | Yes | `/api/assignments` |
| "36 / 48 submitted" | **Needs a definition** | `GET /api/assignments/{id}/students` gives per-student `completedSteps`, `isComplete`; there is no "submitted" field |
| Calendar, "On the ladder" | Yes | `due_date` |
| "View all 8" and sidebar "Assignments" | **No page** | No all-assignments route exists |
| Grading runs table | **Partly** | The API lists one run per submission; there is no batch. Rows would be grouped by assignment |
| Run ID ("GR-2048") | **No** | No batch ID exists |
| Grade config name on a run | **No** | Not in the run list response |
| Grade configs list, count, links | Yes | `GET /api/grader-configs`: name, description, `usageCount`, `isSystemDefault` |
| "CS 101 · 80% tests / 20% style", "All scores out of 100" | **No** | Configs hold no weights and are not tied to a course |
| "Fall 2026 · Teacher workspace" pill | **Partly** | The term must be picked from the teacher's courses |

The light mockup also has a stray "+" between "My courses" and "Create course".

## T5. Existing behavior that is wrong today

The teacher page has the same issues as the student page in D5: placeholders that can stay on
screen, a "Recent submissions" link fixed to course 1, assignment 1, and "Continue working"
always at Step 1 and 0%.

## T6. Open questions

1. Confirm the "no" rows in T3.
2. Build a new `TeacherDashboardView`, and delete `DashboardView` and its placeholder helpers once
   nothing uses them? Recommended: yes.
3. Approve the new GET calls on this page: `/api/courses/{id}/member` per course,
   `/api/steps?assignmentId=` per assignment, `/api/assignments/{id}/students` for the four
   visible rows, `/api/grading-runs`, `/api/grading-runs/summary`, and `/api/grader-configs`?
   Recommended: yes.
4. What counts as "submitted"? Recommended: students who finished every step, over all students.
5. For the Grading runs table, group the latest 100 runs by assignment, with status Running if any
   are queued or running, Needs retry if any failed, otherwise Completed, and show
   "graded / total" with no GR ID or config name? Recommended: yes.
6. For the Grading runs stat, show total runs in the last 7 days, with running and failed counts
   beneath? Recommended: yes.
7. For Grade configs, show each config's description or "Used by N steps", omit the score
   weights and "All scores out of 100", and show the count of configs? Recommended: yes.
8. "View all", "View assignments", and sidebar "Assignments" have no all-assignments page. Link
   them to `/teacher/courses`, which opens the first course? And "View students" to the first
   course's student list? Recommended: yes for now.
9. For "Active assignments" and "Upcoming", count published assignments only; list those not yet
   past due, soonest first, undated last? Recommended: yes.
10. Show the course code as the sequence or term, as on the student page? Recommended: yes.
11. Show the pill as the most recent course's term plus "Teacher workspace", or just "Teacher
    workspace" if there is no term? Recommended: yes.
12. Rename "Grader configs" to "Grade configs" in the sidebar and breadcrumbs? Recommended: yes.
13. Treat the stray "+" in the light mockup as a mistake and leave it out? Recommended: yes.
14. May browser testing use GET requests, signed in as a seeded teacher, with you trying Create
    course? Recommended: yes, and it also covers the unchecked teacher shell.

## T7. Review decisions and result

The user accepted the recommendations for questions 2 to 14. Question 1 was not answered, so the
T3 rows stay "no"; "Add Course" keeps the same callback and modal under its new "Create course" label.

Built on `redesign/teacher-dashboard`:

| Change | Detail |
|---|---|
| Teacher view | `TeacherDashboardView.tsx`; `DashboardView`, `AddCourseLink`, and placeholder helpers removed |
| Shared pieces | `DashboardCalendar`, `DashboardLadder`, `DashboardPanels.module.css`, `useToday`, used by both dashboards |
| Page calls | The GET calls approved in question 3 |
| Shell | Courses moved up, "Assignments" added for teachers, "Grader configs" renamed "Grade configs", pill added to the teacher dashboard |

### Open items

1. **Create course:** confirmed working by the user against the local backend, before the modal
   was restyled. The restyle changed only `CreateCourseModal.module.css`, so the form's fields,
   validation, and `POST /api/courses` wiring are unchanged.
2. **Upcoming assignments** were tested by setting the test tab's clock back to October 22, because
   the seeded due dates have all passed. The data was real.
3. **The grading-run "running" state** and its progress bar were not seen; the seed has no active runs.
4. **TA and admin-only shells** have not been opened in the browser.
5. **"View all", "View assignments", "Assignments", "View students"** open the first course for now.
