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

---

# Part 4: Assignment Views (Student, Teacher, TA)

Step 1 audit for `/{student|teacher|ta}/courses/{courseId}/assignments/{assignmentId}`. Static read
only: no source edits and no requests. Audited on `redesign/teacher-dashboard` at `f15b276`, against
the student and teacher mockups (light only; dark comes from the palette tokens). There is no TA mockup.

## A1. Files in scope

| File | Role | Notes |
|---|---|---|
| `src/app/(app)/{student,teacher,ta}/courses/[courseId]/assignments/[assignmentId]/page.tsx` | Containers | Client, inside `Suspense` |
| `.../teacher/.../[assignmentId]/CreateStepModalContainer.tsx` | Modal container | Teacher only |
| `src/app/components/assignment/{Student,Teacher,Ta}AssignmentView.tsx` | Presenters | One per role |
| `AssignmentHeader`, `StepsListParts`, `StepCard`, `StepInstructions` | Shared presenters | All roles |
| `StepSubmissionArea.tsx` | Submission UI and status | All roles, including staff test submissions |
| `StepEditForm`, `CreateStepModal`, `ConfirmDeleteStepModal` | Teacher editing | Contain the tiptap editor |
| `PastSubmissionModal.tsx` | Attempt viewer | All roles |
| `src/app/(app)/assignments/[id]/assignment.module.css` | Shared styles, 1854 lines | Every presenter above |
| `src/app/components/rich-text/*`, `plain-text/*`, `html-viewer/*` | Editors, viewers | Also used by grading pages |
| `AppShell.tsx` | Breadcrumb, sidebar, top bar | Mockups add top-right actions and course subtitles |

## A2. API calls

| Method | Path | Body or params | Called from | Roles |
|---|---|---|---|---|
| GET | `/api/assignments/{id}` | path | `useAssignmentSteps.ts:29` | All |
| GET | `/api/steps` | `assignmentId` | `useAssignmentSteps.ts:30` | All |
| GET | `/api/steps/progress/{assignmentId}` | path | `useAssignmentSteps.ts:31`, `useStepSubmissions.ts:47` | All |
| GET | `/api/submissions/status` | `ids` | `useGradingStatusPolling` | All, while autograding |
| POST | `/api/submissions` | Form data: `step_id`, `content`, optional `file` | `useStepSubmissions.ts:140,203,266` | All; **starts autograding jobs** |
| POST | `/api/steps/{id}/complete` | path | `student/.../page.tsx:50` | Student |
| GET | `/api/submissions` | none | `useAssignmentNeedsGrading.ts:29`, every 10 seconds | Teacher, TA |
| PATCH | `/api/steps/{id}` | Step draft | `useStepEditing.ts:244` | Teacher |
| DELETE | `/api/steps/{id}` | path | `useStepEditing.ts:332` | Teacher |
| POST | `/api/steps` | Step form | `useCreateStepForm` | Teacher |
| GET | `/api/grader-configs`, `/api/grader-configs/limits`, submission and grading types | none | Editing and create hooks | Teacher |

## A3. Interactive elements

| Element | Location | Action | Endpoint | Confirmed by me |
|---|---|---|---|---|
| Step header expand/collapse | `StepCard.tsx:46` | Local state; locked steps blocked for students | None | no |
| Submit Rich Text / Plain Text / Solution, Request Checkoff | `StepSubmissionArea.tsx:334,397,491` | Submits an attempt | `POST /api/submissions` | no |
| File chooser, clear file | `StepSubmissionArea.tsx:428,468` | Local; accepts `.zip` and checks `maxUploadMb` | None | no |
| Re-attempt, Cancel | `StepSubmissionArea.tsx:244,326` | Local state | None | no |
| Continue / Mark Complete | `StepSubmissionArea.tsx:189,606` | Completes a step | `POST /api/steps/{id}/complete` | no |
| View submission | `StepSubmissionArea.tsx:583` | Opens `PastSubmissionModal` | None | no |
| Grader, Grading runs, Progress overview links | `TeacherAssignmentView.tsx:145-186`, `TaAssignmentView.tsx:64-105` | Navigation, with needs-grading badge | None directly | no |
| Add Step, Create First Step, add-step card | `StepsListParts.tsx` | Opens `CreateStepModal` | `POST /api/steps` | no |
| Edit step, save, publish, draft, cancel, delete | `StepCard.tsx:195`, `StepEditForm.tsx` | Edits a step | `PATCH`, `DELETE /api/steps/{id}` | no |

## A4. Tiptap and behavior to preserve

- **Editor** (`RichTextEditor.tsx:72`): StarterKit (headings 1 to 3, links), Placeholder, TaskList,
  TaskItem, Image with base64; `immediatelyRender: false`; `onUpdate` sends JSON and text.
- **Viewer** (`RichTextViewer.tsx:58`): same content schema, read-only, `immediatelyRender: false`.
- **Content format:** rich text submissions are `JSON.stringify` of the tiptap document.
- **Keep:** autograding status pill and timers, polling, error reasons, attempts list, attempt limits,
  minimum score notice, locked steps, HTML instructions (`HtmlViewer`), plain text editor, success and
  error alerts, the 10-second needs-grading refresh, `assignment.module.css` for anything unchanged.
- The page has no `data-testid`, env vars, or analytics of its own.

## A5. Mockups compared with available data

| Mockup element | Available today? | Source or gap |
|---|---|---|
| Course and assignment title | Yes | `assignment.course`, `assignment.title` |
| Course code | **Partly** | Sequence or term only |
| Step number, title, type, points | Yes | Step response |
| Published badge | Yes, read-only | `visableToStudents`; publishing happens on the course page |
| Student and step counts, total points | Yes | Steps, plus `GET /api/assignments/{id}/students` for the roster |
| "44/48 submitted" per step | **Needs a new read** | `GET /api/submissions`, counted per step |
| Progress overview counts | **Needs a new read** | `GET /api/assignments/{id}/students`: `isComplete`, `completedSteps` |
| Grading runs panel | **Partly** | `GET /api/grading-runs` with `assignmentId` is per run; no "Run #014" batch number |
| "Grade all steps" | **No such action** | `POST /api/grading-runs/rerun-latest` re-runs one step's latest submissions and starts jobs |
| "Student preview" | **No such feature** | Teachers are blocked from `/student` pages by role |
| "Edit assignment settings", hero pencil | Partly | The edit modal exists on the course page only |
| Submission box type, file size | Yes | Submission type, `maxUploadMb` |
| "Python file (.py)", ".py only" | **No** | Uploads are `.zip` only and types are generic |
| Grading box | Partly | Grading type and points; no "Automated + teacher review" label |
| Grading criteria rows | **No** | No rubric data exists |
| Student progress, next step | Yes | Step progress |
| "Draft saved", "Draft" status | **No** | Student drafts exist only in the open tab; `isDraft` is a teacher concept |
| Due date | Yes | Shown in the browser's time zone; no "ET" is stored |
| Instructor | **No** | `teacher_id` only |
| Drag and drop upload | **No** | Click to choose only |

## A6. Open questions

1. Confirm the "no" rows in A3.
2. Keep the three role views and the existing hooks, and rebuild the layout and styles around them?
   Recommended: yes.
3. Teachers and TAs can submit test attempts today, which the mockup does not show. Keep this in a
   collapsed "Test this step" section? Recommended: yes.
4. No rubric data or file-type detail exists. Remove "Grading criteria" and show the real submission
   type, upload limit, grading type, and points? Recommended: yes.
5. Approve one load of `GET /api/submissions`, `GET /api/assignments/{id}/students`, and
   `GET /api/grading-runs` with `assignmentId` for teachers and TAs? Recommended: yes.
6. "Grade all steps" has no matching action. Make it a link to the existing grader page, labeled
   "Grade submissions" and keeping the needs-grading count? Recommended: yes.
7. Leave out "Student preview", since it does not exist? Recommended: yes.
8. For the Grading runs panel, group each step's recent runs with status and "N of M processed",
   with no run number? Recommended: yes.
9. Keep upload rules as they are (`.zip`, real size limit, click to choose), in the mockup's dashed
   area? Recommended: yes.
10. Use "Submit step" on every submit button except "Request checkoff"? Recommended: yes.
11. Leave out "Draft saved" and "Draft", and show real statuses: Not started, In progress,
    Submitted, Graded, Locked, Error? Recommended: yes.
12. Keep everything in A4 that the mockup omits, restyled inside the step body? Recommended: yes.
13. In Assignment details, omit Instructor and "ET", and use the browser's time zone?
    Recommended: yes.
14. For students, show points earned out of total, since the page shows that today? Recommended: yes.
15. On assignment pages, use the breadcrumb "My courses / Course / Assignment" and show course
    subtitles in the sidebar, as in the mockups? Recommended: yes.
16. Show "Published" as a read-only badge, and reuse the course page's edit modal for the pencil
    and "Edit assignment settings"? Recommended: yes.
17. Give TAs the teacher layout, without create, edit, or delete? Recommended: yes.
18. Restyle the step edit form, Create Step, Delete Step, and past-submission modals, and the
    tiptap toolbar, with CSS only? Recommended: yes.
19. May browser testing use GET requests, signed in as a seeded student, teacher, and TA, with you
    trying a real submission and step create, edit, and delete? Recommended: yes.

## A7. Review decisions and result

The user accepted the recommendations for questions 2 to 19. Question 1 was not answered, so the
A3 rows stay "no"; their handlers and destinations were kept, apart from the changes listed here.

Built on `redesign/assignment-views`:

| Change | Detail |
|---|---|
| Layout | New hero, step cards, and right-hand panels in `AssignmentPage.module.css`, `AssignmentRail.tsx`, `StaffStepBody.tsx` |
| Page calls | Teacher and TA add `useAssignmentOverview`: one load each of `/api/assignments/{id}/students`, `/api/submissions`, `/api/grading-runs?assignmentId=` |
| Unchanged | `useAssignmentSteps`, `useStepSubmissions`, `useStepEditing`, tiptap editor and viewer files, all API modules |
| Button labels | "Submit Rich Text / Plain Text / Solution" are now "Submit step"; "Request Checkoff" is unchanged |
| Staff links | Grader, Grading runs, and Progress overview moved from icons to the right-hand panels and top bar |
| Staff test submission | Moved into a collapsed "Test this step" section |
| Assignment settings | Reuses the course page's `CreateAssignmentModalContainer` in edit mode |
| Removed dead code | `handleTogglePublish`, `handleGradeStep`, and `onToggleEditMode` wiring and `StepGradeButton`, none of which the views used |
| Older styles | `--color-*` names are mapped to the palette inside the assignment page; hard-coded colors replaced and square corners rounded in the step, modal, and editor stylesheets |

### Open items

1. **Real actions:** confirmed working by the user against the local backend: submit a step,
   re-attempt, continue, create, edit, and delete a step, and save assignment settings.
2. **HTML instructions** still render on a white background in dark mode, because the existing
   `HtmlViewer` shows teacher-authored HTML in its own frame.
3. **The tiptap toolbar and plain text editor** stylesheets are shared with the grading pages, so
   their rounded corners appear there too.
4. **Lint:** existing errors remain at `StepSubmissionArea.tsx:164`, `ConfirmDeleteStepModal.tsx:106`,
   and `ConfirmPublishModal.tsx:80`, on lines this work did not change.

## A8. Modal restyle

All 12 dialogs now share the Create Course modal's look through CSS only: Create Step, Delete Step,
Publish, Past Submission, Create and Edit Assignment, Add Students, Remove Student, Create, Edit,
and Delete User, and Logging Settings. Their fields, validation, and handlers are unchanged.

### Test incident

While looking for the Publish dialog, browser testing clicked the unpublish button for
**REST API Basics** (assignment 2) as `dakota@example.com`. Unpublishing has no confirmation step,
so it sent `PATCH /api/assignments/2`, which succeeded and made the assignment hidden from students
in the local database. This was outside the GET-only testing agreement. With the user's approval,
it was re-published through the app's Publish confirmation.

### Browser check

All 12 dialogs were opened in the browser and closed with Cancel or the X, after reading each trigger
in the code. No form was submitted, and no requests other than GETs were sent during this check.
Change Name, Past Submission, Add Students, Create User, Logging Settings, and Create Step were
viewed in both themes. Delete User was viewed in light mode and at 375px.

---

# Part 5: Course Page (Student, Teacher, TA)

Step 1 audit for `/{student|teacher|ta}/courses/{courseId}`. Static read only: no source edits and
no requests. Audited on `redesign/assignment-views` with its uncommitted changes. There is no mockup.

## C1. Files in scope

| File | Role | Notes |
|---|---|---|
| `src/app/(app)/{student,teacher,ta}/courses/[courseId]/page.tsx` | Containers | Client |
| `.../teacher/courses/[courseId]/CreateAssignmentModalContainer.tsx` | Modal container | Keep as is |
| `src/app/components/course/{Student,Teacher,Ta}CourseView.tsx` | Presenters | One per role |
| `src/app/components/course/AddAssignmentLink.tsx` | Add button | Teacher |
| `src/app/components/course/types.ts` | Formatters, grading count | `calculateCourseNeedsGradingCount` is also used by the assignment hook |
| `src/app/(app)/courses/[id]/course.module.css` | Styles, 697 lines | Course views and `AddAssignmentLink` only |

Nothing here uses tiptap. There are no forms outside the modals, no `data-testid`, and no analytics.

## C2. API calls when the page loads (all GET)

| Method | Path | Called from | Roles | Used for |
|---|---|---|---|---|
| GET | `/api/assignments?courseId=` | Each `page.tsx` | All | Assignment list |
| GET | `/api/steps/progress/{assignmentId}` | `student/.../page.tsx:44`, per assignment | Student | Progress, upcoming state |
| GET | `/api/courses/{id}`, falling back to `/api/courses` | Teacher, TA `page.tsx` | Teacher, TA | Title, sequence |
| GET | `/api/courses/{id}/member` | Teacher, TA `page.tsx` | Teacher, TA | Student and TA counts |
| GET | `/api/steps?assignmentId=` | Teacher, TA `page.tsx`, per assignment | Teacher, TA | Needs-grading count |
| GET | `/api/submissions` | Teacher, TA `page.tsx` | Teacher, TA | Needs-grading count |

The student page never loads the course: its heading is the literal word "Assignments".

## C3. Interactive elements

| Element | Location | Action | Endpoint | Confirmed by me |
|---|---|---|---|---|
| Students card | `TeacherCourseView.tsx:61`, `TaCourseView.tsx:49` | `/{role}/courses/{id}/students` | None directly | no |
| Needs grading card | `TeacherCourseView.tsx:90`, `TaCourseView.tsx:77` | `/courses/{id}/grader` | None directly | no |
| Assignment card | All views | Opens the assignment for that role | None directly | no |
| Progress overview icon | `TeacherCourseView.tsx:129` | Opens progress overview | None directly | no |
| Publish icon, when unpublished | `TeacherCourseView.tsx:146` | Opens `ConfirmPublishModal` | `PATCH /api/assignments/{id}` after confirming | no |
| Unpublish icon, when published | `TeacherCourseView.tsx:146` | **Unpublishes immediately, with no confirmation** | `PATCH /api/assignments/{id}` | no |
| Edit icon | `TeacherCourseView.tsx:180` | Opens the edit modal | `PATCH /api/assignments/{id}` after saving | no |
| Add Assignment, bottom add bar | `AddAssignmentLink.tsx`, `TeacherCourseView.tsx:199` | Opens the create modal | `POST /api/assignments` after saving | no |

## C4. Proposed layout

No mockup exists, so this follows the dashboards and assignment pages.

**Teacher:** a tinted header with the sequence or term, course title, and a summary line. Below it,
stat cards for Enrolled students, TAs, Requires grading, and Published assignments. Then "Assignments"
with "+ Create assignment", rows matching the step cards (number, title, due date, Published or Not
published pill, and the progress, publish, and edit buttons), and the dashed "Create a new assignment" row.
A right-hand rail holds the shared Calendar and On the ladder, plus a Roster panel and a Grading panel.

**TA:** the same layout without create, publish, or edit.

**Student:** the same header using the real course name, assignment rows with a progress bar and
status, and a right-hand rail with "Your progress" in the course, the Calendar, and On the ladder.

## C5. Open questions

1. Confirm the "no" rows in C3.
2. Is the proposed layout right, including the added stat cards, Calendar, and On the ladder?
   Recommended: yes.
3. Include the TA view? It shares this stylesheet and would otherwise keep the old look.
   Recommended: yes.
4. Add one `GET /api/courses` on the student page to show the real course name? The endpoint for a
   single course documents that only teachers may use it. Recommended: yes.
5. Keep the assignments' current order, or sort soonest due first? Recommended: soonest due first,
   with undated last.
6. Unpublishing happens instantly, which caused the test incident in A8. Add a confirmation using the
   existing Publish modal's style? Recommended: yes. This changes behavior, so it needs your approval.
7. Keep the "Needs grading" link going to `/courses/{id}/grader`? Recommended: yes.
8. May browser testing use GET requests as a seeded student, teacher, and TA, only opening pop-ups and
   not clicking publish or unpublish? You would try create, edit, and publish. Recommended: yes.

## C6. Review decisions and result

The user accepted the recommendations for questions 2 to 8. Question 1 was not answered, so the C3
rows stay "no"; their destinations and handlers were kept, apart from the changes listed here.

Built on `redesign/assignment-views`, uncommitted:

| Change | Detail |
|---|---|
| Views | All three rebuilt with the assignment header, panels, dashboard calendar, and On the ladder |
| Student page | Adds `GET /api/courses` to show the real course name |
| Order | Assignments sort soonest due first, undated last |
| Unpublish | Now confirms first, using `ConfirmPublishModal` with `isUnpublish` |
| Labels | "Add Assignment" is now "+ Create assignment"; the bottom add bar is "Create a new assignment" |
| Removed | `AddAssignmentLink.tsx`, `course.module.css`, and `formatSequenceSubtitle`, which invented a "Sequence 465" fallback |
| Shell | Course pages use the "My courses" breadcrumb and sidebar course subtitles |

### Open items

1. Create, edit, publish, and the new unpublish confirmation: confirmed working by the user against
   the local backend.
2. Admin-only sidebar remains unchecked.
3. Existing `react-hooks/set-state-in-effect` lint errors remain in the three course pages' effects.

---

# Part 6: Progress Overview

Step 1 audit for `/{teacher|ta}/courses/{courseId}/assignments/{assignmentId}/progress-overview`.
Static read only: no source edits and no requests. Audited on `shinny-ui` at `b9e63a4`. There is no
mockup. Despite the name, this is a staff page showing every student's progress; students have no version.

## P1. Files in scope

| File | Role | Notes |
|---|---|---|
| `src/app/(app)/{teacher,ta}/.../progress-overview/page.tsx` | Containers | Client; identical except `rolePrefix` |
| `.../grade-overview/page.tsx` | Redirect | Sends to `progress-overview`; keep as is |
| `src/lib/hooks/useGradeOverview.ts` | Data and expand state | Keep as is |
| `src/app/components/grade-overview/GradeOverviewView.tsx` | Page presenter | Staff |
| `StudentGradeRow`, `StepProgressRow`, `StepStatusBadge` | Row presenters | Staff |
| `StepSubmissionsOverview.tsx` | Attempts, content, feedback | Uses `RichTextViewer` read-only, `SubmissionContentDisplay` |
| `GradeOverviewView.module.css` | Styles, 34 hard-coded colors | **Also used by the student-grades pages** |

## P2. API calls (all GET)

| Method | Path | Called from | When |
|---|---|---|---|
| GET | `/api/courses/{id}` | `useGradeOverview.ts:41` | Page load |
| GET | `/api/assignments/{id}` | `useGradeOverview.ts:42` | Page load |
| GET | `/api/steps?assignmentId=` | `useGradeOverview.ts:43` | Page load |
| GET | `/api/assignments/{id}/students` | `useGradeOverview.ts:44` | Page load |
| GET | `/api/assignments/{id}/students/{studentId}/steps` | `useGradeOverview.ts:96` | First time a student row opens |

The page makes no writes, and has no forms, `data-testid`, env vars, or analytics of its own.
`feedbackHtml` is sanitized before inline display and must stay that way.

## P3. Interactive elements

| Element | Location | Action | Endpoint | Confirmed by me |
|---|---|---|---|---|
| Student row | `StudentGradeRow.tsx:34` | Expands; loads steps once | `GET .../students/{studentId}/steps` | no |
| Step row | `StepProgressRow.tsx:35` | Expands attempts | None | no |
| Submission file links | `SubmissionContentDisplay` | Shared content display | Unchanged | no |

## P4. Proposed layout

No mockup exists, so this follows the assignment and course pages.

- **Header:** tinted card with the sequence and course name, "Progress overview", and a line such as
  "REST API Basics · 3 steps · 40 points".
- **Stat cards:** Students, Completed, In progress, Not started.
- **Student list:** a search box and status filter, then rows with initials, name, email, a progress
  bar with steps completed, status pill, points, and a chevron.
- **Expanded student:** step rows styled like the step cards, with number, title, status, and score;
  opening a step shows its attempts, content, feedback, and autograder output.
- **Right-hand rail:** Class progress with average score, a Grading panel linking to the existing
  grader and grading runs pages, and Assignment details with the due date and a link back to the assignment.

## P5. Open questions

1. Confirm the "no" rows in P3.
2. Is the proposed layout right? Recommended: yes.
3. TAs use this same view, so the redesign would apply to them too. Recommended: yes.
4. Add a search box and status filter that work only on the loaded list, with no new requests?
   Recommended: yes.
5. List students alphabetically by name, instead of the API's order? Recommended: yes.
6. Ungraded attempts currently show "0/10", which reads like a real score. Show "Not graded" until a
   grade exists? Recommended: yes.
7. The student-grades pages share the stylesheet. Put the redesign in new styles and leave those pages
   unchanged until they are redesigned? Recommended: yes.
8. May browser testing use GET requests as a seeded teacher and TA, including opening student and
   step rows? Recommended: yes. The page has no write actions.

## P6. Review decisions and result

Decisions: P5 items 2-8 accepted as recommended. P3 rows were not separately confirmed, so they
stay "no" and no handler or endpoint changed.

Built:
- `GradeOverviewView` and `StudentGradeRow` rebuilt. New `OverviewStepRow` and `ProgressOverview.module.css`.
- Search and status filter work on the loaded list only and send no requests. Students sort by name.
- `useGradeOverview` is unchanged. Containers add `useToday` and pass `assignment` and `steps.length`.
- `StaffDetailsPanel` gained an optional `backHref`.
- Student-grades: `StepProgressRow` and `components/student-grades/` are unchanged. New attempt
  styles are scoped under `.redesignedSteps`, and "Not graded" needs the `showNotGraded` prop.

Change found in testing: a student with points but no finished step now shows "In progress"
rather than "Not started". With approval, `useAssignmentOverview` now uses the same rule, so the
assignment page rail and this page agree. Only its count changed, not its requests.

Checked: typecheck, lint on changed files, and production build pass. Teacher in dark, light and
375px with no overflow; TA in dark. Student and step rows, filter, search, empty search message.
No console errors. API traffic on this page was GET only.
Not checked: student-grades pages in the browser (confirmed from code and an empty diff only).

---

# Part 7: Grader

Audit only. No source file has changed and no request was sent. Status: waiting for review.

## G1. Files in scope

| File | Role | Plan |
|---|---|---|
| `app/(app)/teacher/courses/[courseId]/assignments/[assignmentId]/grader/page.tsx` | Container, teacher | Same data, new view props if needed |
| `app/(app)/ta/.../grader/page.tsx` | Container, TA. Differs only in role and links | Same |
| `app/(app)/courses/[id]/grader/page.tsx` | Container, whole course. Linked from course pages | Depends on G6 item 2 |
| `components/assignment-grader/AssignmentGraderView.tsx`, `AssignmentGraderSubmissionCard.tsx`, `StepDivider.tsx`, `.module.css` | Presenters | Rebuild |
| `components/assignment-grader/types.ts` | Grouping and draft helpers | Keep. May add display helpers |
| `components/course-grader/CourseGraderView.tsx` | Presenter. Reuses the submission card | Depends on G6 item 2 |
| `components/grading/SubmissionContentDisplay.tsx`, `components/grading-status/*`, `components/html-viewer` | Shared display | Reuse. Restyle only inside the grader |
| `lib/hooks/useAssignmentGrader.ts`, `useCourseGrader.ts`, `useGradingStatusPolling.ts` | Data and mutations | Keep. Only change if G6 item 4 is approved |

Out of scope: `components/grading/StepGradingView.tsx` (`/grading/[stepId]`). It is only linked from
a grading run's detail page, so it fits better with the grading runs redesign.

## G2. API calls

| When | Call | Called from |
|---|---|---|
| Load | GET `getCourseById`, `getAssignmentById`, `getSteps`, `getCourseMembers`, `getSubmissions` | `useAssignmentGrader` |
| Load, course grader | Also `getAssignments(courseId)` and `getSteps` for each assignment | `useCourseGrader` |
| While autograding | GET `/api/submissions/status` every 2s, backing off to 15s | `useGradingStatusPolling` |
| When autograding finishes | GET `/api/submissions/{id}` | `handleAutogradeSettled` |
| **Submit Grade / Change Grade** | **PATCH `/api/submissions/{id}`** with `{ grade, feedback_html }` | `handleSaveGrade` |
| **Regrade** | **POST `/api/submissions/{id}/regrade`**. Starts an autograding job | `handleRegrade` |

No new endpoint is needed. Everything the proposed layout shows is already in the loaded data.

## G3. Interactive elements

| Element | Location | Effect | Confirmed by me |
|---|---|---|---|
| Submit / Change Grade button | Submission card | PATCH, then `notifySubmissionGraded` | no |
| Regrade button | `GradingTimelineDetails`, only on ERROR status | POST, starts a job | no |
| Score input `grade-{id}`, feedback textarea `feedback-{id}` | Submission card | Local draft through `onDraftChange` | no |
| Zip file link | `SubmissionContentDisplay` | Links to `/api/submissions/{id}`. See G5 item 1 | no |
| View Raw toggle | `SubmissionContentDisplay` | Local | n/a |
| Needs Grading / Graded tabs, sort buttons | View toolbar | Hook state | n/a |
| View previous attempts | Submission card | Local | n/a |
| Grading runs link | View toolbar. Hidden without autograded steps | Route | n/a |

Behavior to keep: loading and empty states, autograding status and timeline, "You can grade this
once autograding finishes", "Grade submitted" confirmation, "Graded by", read-only result for
graded autograde or no-grading steps, draft preservation while on the page, Tiptap JSON, HTML and
plain text submission display. The feedback field is a plain textarea, not Tiptap.

## G4. Proposed layout

A two-pane workspace replaces the long stack of cards.

Header: tinted card with course, "Grader", and assignment, steps and points. The Grading runs link
stays, and only appears when there are autograded steps.

Left, the queue: Needs grading and Graded tabs with counts, search by name or email, step filter,
and sort. Each row: initials, name, step, attempt count, submitted time, status pill.

Right, the selected submission:
- Student name, email, step, "3 of 12", and Previous and Next buttons.
- **This student's steps**: one chip per step with its status, so you can jump between a student's
  work without returning to the queue.
- **Attempts**: one tab per attempt with number, date and score. The latest opens by default.
- The selected attempt's content, autograder output, feedback, and who graded it.
- **Grading panel**: score, feedback and Submit Grade, in a side column that stays visible while
  you scroll. It always grades the latest attempt. On an older attempt the panel says so and offers
  "Back to latest".

After a grade is saved, the student leaves Needs grading and the next one opens. If the save
fails, the student stays selected, so a failed save never skips anyone.

Mobile: the queue fills the screen, tapping a row opens the submission, and a back link returns.
The grading panel sits under the submission.

Search, step filter and selection stay in the presenter and send no requests.

## G5. Existing behavior that is wrong today

1. **Zip downloads look broken.** The link points to `/api/submissions/{id}` on the Next.js server,
   which has no such route or rewrite. On the backend that path returns submission JSON, and the
   submissions controller has no file download route. Found by reading code and not tested. A real
   fix needs a backend endpoint, so it is out of scope. The link is left as is unless told otherwise.
2. **Older attempts show the wrong number.** `solution.attempts` is the student's total, so every
   past attempt gets the same number. Attempts should be numbered by date.
3. **Past attempts hide their score details.** Feedback and autograder output are in the data but
   are not shown for older attempts.
4. **Failed saves are silent.** `handleSaveGrade` has no error path, so nothing tells the grader.
5. **An empty score saves as 0.** Submit is enabled with no score entered.
6. **Scores above the maximum are accepted.** The field's `max` is not enforced on click, and the
   server only checks for a minimum of 0.
7. **Feedback alone cannot be changed on a graded attempt.** Change Grade stays disabled unless the
   score changes.
8. **A made-up email is displayed** (`student{id}@school.edu`) when a student is not in the member
   list.
9. **Graded tab has no sort**, and it is always grouped by step.

## G6. Open questions

1. Confirm the G3 rows marked "no" stay wired as they are. Recommended: yes.
2. Should the course-wide grader get the same workspace, with an assignment filter added?
   Recommended: yes. Course pages link there, and leaving it would keep the old card design.
3. Is the G4 layout right? Recommended: yes.
4. Show an error when a save fails? This needs a small change to the two grader hooks, which are
   on the protected list. The PATCH call stays the same. Recommended: yes.
5. Block an empty score and a score above the maximum, with a clear message? Recommended: yes.
6. Allow saving a feedback-only change on a graded attempt? It uses the same PATCH. Recommended: yes.
7. Number attempts by date and show past feedback and autograder output? Recommended: yes.
8. Keep the zip link as is and note the problem for a backend fix? Recommended: yes.
9. Show "Email unavailable" in place of the made-up address? Recommended: yes.
10. Commit the progress overview work first, then start `redesign/grader` from it? Recommended: yes.
11. Browser testing: GET requests only as a seeded teacher and TA, with no clicks on Submit, Change
    Grade or Regrade? You would then test those. Recommended: yes, since both change data and
    Regrade starts a job.

## G7. Review decisions and result

Decisions: all G6 recommendations accepted. G3 rows stay wired as they were.

Built:
- New `GraderWorkspace`, `GraderSubmissionDetail`, `GradingPanel`, `graderDisplay.ts`, and
  `GraderWorkspace.module.css`. The assignment and course-wide graders both use the workspace.
- Removed `AssignmentGraderSubmissionCard`, `StepDivider`, and the two old grader stylesheets.
- `useAssignmentGrader` and `useCourseGrader`: added `saveErrors`. The PATCH call is unchanged.
  The made-up fallback email now reads "Email unavailable".
- Graded tab now follows the sort control.

Found during testing, not in G5: `GET /api/submissions` sends `feedback_html`, but the generated
type and the old code read `feedbackHtml`. The old grader therefore never showed stored feedback or
autograder output, and Change Grade sent blank feedback, erasing what was stored. `feedbackOf` and
`feedbackDraftOf` in `assignment-grader/types.ts` read both names. The step grader
(`components/grading/types.ts`, `StepGradingView.tsx`) had the same mismatch and now uses the same
helpers. Its design is unchanged and waits for the grading runs redesign.

Checked: typecheck, lint on changed files, and production build pass. TA in dark and light, 1500px
and 375px; teacher at 375px; course-wide grader as TA and teacher. Attempts, older-attempt notice,
step chips across tabs, assignment and step filter options, over-limit and empty score messages,
feedback prefill, and Change Grade enabling on a feedback-only edit. No console errors. Apart from
sign-in, only GET requests were sent.

Not checked, needs your test: Submit Grade, Change Grade, Re-run grading, moving to the next student
after a real save, the failed-save message, "Email unavailable", and the zip link (G5 item 1).

---

# Part 8: Grading Runs, Grader Configs, Logs, Users, Jobs

Audit only. No source file has changed and no request was sent. Status: waiting for review.

## R1. Files in scope

| Group | Routes | Presenters | Hooks |
|---|---|---|---|
| Grading runs | `/teacher/grading-runs`, `/ta/grading-runs`, each `[runId]`, and `.../assignments/[assignmentId]/grading-runs` for both roles | `components/grading-runs/*` | `useGradingRuns`, `useGradingRunsPage`, `useGradingRunDetail` |
| Grader configs | `/teacher/grader-configs`, `new`, `[configId]` | `components/grader-configs/*` | `useGraderConfigs`, `useGraderConfigForm` |
| Logs | `/teacher/logs`, `logs/requests/[requestLogId]` | `components/admin-logs/*` | `useAdminLogsPage`, `useRequestLogDetail` |
| Users | `/teacher/users`, `[userId]` | `components/users/*` | `useAdminUsersPage`, `useAdminUserDetail`, `useCreateUserForm`, `useEditUserForm`, `useEditNameForm`, `useEditRoleForm` |
| Jobs | `/teacher/jobs`, `[jobKey]` | `components/jobs/*` | `useAdminJobsPage`, `useAdminJobDetail` |

Shared styles:
- `grading-runs.module.css` styles runs, logs, users and jobs, so restyling it moves four groups together.
- `users/UsersView.tsx` and `RoleList.tsx` import the course page `students.module.css`.
- `GraderConfigSelect` and `grader-configs/types.ts` are also used by the step create and edit forms,
  so they must not change visibly there.
- Modals already use the redesigned modal styles.

All five groups still use the older design: page margins, square panels, a title with a line, and
`--color-*` tokens. No raw hex values were found in their stylesheets.

## R2. API calls

| Group | Reads (GET) | Writes |
|---|---|---|
| Grading runs | `/api/grading-runs`, `/summary`, `/health`, `/{id}`, plus courses, assignments, steps for filters. Polls while runs are active. Downloads from `/api/grading-runs/{id}/files/{submission,grader,activity}` | **POST `/api/grading-runs/{id}/rerun`**, **POST `/api/grading-runs/rerun-latest`** (starts jobs) |
| Grader configs | `/api/grader-configs`, `/{id}`, `/{id}/usage`, `/limits`, profile | **POST** create, **PATCH** `/{id}`, **POST** `/{id}/duplicate`, **DELETE** `/{id}`, **PATCH** `/limits` |
| Logs | `/api/admin/logs/requests`, `/requests/{id}`, `/app`, `/app/{id}`, `/settings`. Polls when Live is on | **PATCH `/api/admin/logs/settings`** |
| Users | `/api/users/search` (debounced), `/{id}`, `/{id}/role-options`, profile | **POST** `/api/users`, **PATCH** `/{id}/name`, `/email`, `/password`, `/roles`, **DELETE** `/{id}` |
| Jobs | `/api/admin/jobs`, `/{key}`, `/{key}/runs`. Polls while a job runs | **POST `/api/admin/jobs/{key}/run`**, **PATCH `/api/admin/jobs/{key}`** |

No new endpoint is needed.

## R3. Interactive elements tied to endpoints

| Element | Location | Behavior today | Confirmed by me |
|---|---|---|---|
| Re-run (run detail) | `GradingRunDetailView` | Confirms only when the submission is graded | no |
| Re-run latest (step filter) | `GradingRunsView` | Confirms inline | no |
| Failing step "show" link | `GradingRunsView` | Sets filters only | n/a |
| Submission, grader, activity downloads | `RunDownloads`, `RunActivity` | Submission download warns first | no |
| Duplicate, Delete config | `GraderConfigsListView` | Delete confirms inline, blocked while in use | no |
| Save config, Duplicate | `GraderConfigFormView` | Validation errors listed at top | no |
| Save limits | `GraderConfigsListView`, admins only | Saves on click | no |
| Logging Settings save | `LoggingSettingsModal` | Saves on submit | no |
| Create, edit, delete user | Users modals and `UserFieldEditor` | Delete asks for the email to be typed | no |
| **Run now** | `JobsView`, `JobDetailView` | **Starts immediately, no confirmation** | no |
| **Schedule controls** | `JobDetailView` | **Checkbox, radios and selects save on change** | no |

Behavior to keep: filters stored in the URL for runs and logs, Live polling and last-updated time,
Load more and pagers, platform admin guard (`useRequirePlatformAdmin`), the empty iframe sandbox on
grader feedback, warnings on editing the app default and shared configs, and every error, loading
and empty state. No Tiptap on these pages.

## R4. Proposed layouts

No mockups exist for these pages, so they extend the assignment and course page patterns: tinted
header card, rounded panels, stat cards, inset table headers, status pills and a right rail.

| Page | Layout |
|---|---|
| Grading runs list | Header, health line, clickable status stat cards with median wait and grading time, failing steps panel, one filter toolbar, then the runs table |
| Run detail | Main: result, grader output tabs, feedback, activity. Rail: status and Re-run, timeline, files, config used, other runs |
| Configs list | Header with New config, config rows with usage and actions. Rail: platform limits for admins |
| Config form | Main: the existing sections as panels. Rail stays visible: Save, warnings, output contract, steps using it |
| Logs | Header with Settings, Requests and Errors tabs, filter toolbar, Live and Refresh, table |
| Request detail | Main: request and response data, related logs. Rail: who, when, result |
| Users | Header with Create user, search, role chips, rows with initials, name, email, role pills, pager |
| User detail | Profile card with initials and roles, account fields, danger zone |
| Jobs | Header, rows with name, description, schedule, last run pill, next run, Run now |
| Job detail | Main: last run and run history. Rail: Run now, schedule |

Below 768px, tables become stacked rows so nothing scrolls sideways.

## R5. Existing behavior that looks wrong

1. **Run now has no confirmation** on either jobs page, and some jobs delete data such as old logs.
2. **TAs see a link to `/teacher/grader-configs/{id}`** on run details, while the sidebar only offers
   configs to teachers. Found by reading code and not tested.
3. **Grader output renders on white in dark mode** on run details and the step grader, because it
   sits in an iframe with no theme styles. Run detail's frame must keep its empty sandbox.

## R6. Open questions

1. Confirm the R3 rows marked "no" stay wired as they are, apart from item 3. Recommended: yes.
2. Are the R4 layouts right? Recommended: yes.
3. Add a confirmation step to Run now? Same POST. Recommended: yes.
4. Keep schedule controls saving as soon as they change? Recommended: yes, since it is existing
   behavior.
5. Change tables to stacked rows on mobile? Recommended: yes.
6. Show the config name as plain text for TAs instead of the teacher link? Recommended: yes.
7. Give grader output theme-matched colors in dark mode by adding a style block to the iframe
   content, without loosening the sandbox? Recommended: yes.
8. Move Users off the course `students.module.css` and leave the course students page alone?
   Recommended: yes.
9. Also move the step grader (`/grading/[stepId]`) onto the new workspace, as the last step?
   Recommended: yes. Run details link to it, and it is the last old-style grader.
10. Commit the grader once your save tests pass, then build on `redesign/admin-pages` with one commit
    per page group? Recommended: yes.
11. Browser testing: GET requests only, as the seeded teacher-admin and TA, with no clicks on any
    R3 write control, including schedule controls and downloads? You would then test those.
    Recommended: yes, since several start jobs or change platform settings.

## R7. Review decisions and result

Decisions: all R6 recommendations accepted. Item 10 waits on the grader save tests, so nothing is
committed yet.

Built:
- `grading-runs.module.css` and `grader-configs.module.css` moved to the palette, with the shared
  tinted header, rounded panels, inset table headers, and stacked table rows below 768px.
- Main column and rail on run, request and job details. Grader config Save moved to the top of the
  rail. Platform limits moved to a rail on the config list.
- `UsersView` and `RoleList` no longer use the course `students.module.css`.
- `useFrameThemeStyle` writes theme colors into the run feedback frame. Its empty sandbox is unchanged.
- Run now asks for confirmation on both jobs pages. The POST is unchanged.
- TAs see the config name as plain text on run details.
- `StepGradingView` now uses `GraderWorkspace` in a one-step mode. `useStepGrading` gained
  `saveErrors`, matching the other grader hooks. The unused checkoff prop was removed from the view;
  the hook is otherwise unchanged.

Checked: typecheck and production build pass, and lint shows no errors on the changed folders. As
the seeded teacher-admin: grading runs with rows, run detail, config list and form, logs, the
Logging settings modal, users, user detail, jobs, job detail and the step grader, in dark at
1500px. Light mode was checked on job detail only. At 375px, runs, run detail, config form, jobs
and users had no overflow. As the TA: run detail has no config link. No console errors. No write
control was clicked.

Not checked, needs your test: Run now confirmation, schedule controls, config save, duplicate and
delete, limits and logging settings save, user create, edit and delete, re-run actions, and downloads.
The seed has no request logs, so the logs table and request detail page were not seen with rows.

---

# Part 9: Platform Admin Dashboard

Audit only. No source file has changed and no request was sent. Status: waiting for review.

## PA1. What exists today

| File | Role |
|---|---|
| `app/(app)/admin/layout.tsx` | Guard: `useRequirePlatformAdmin`, nothing mounts until confirmed |
| `app/(app)/admin/dashboard/page.tsx` | Container. Only reads the greeting name |
| `components/dashboard/AdminDashboardView.tsx` | Presenter. Only "Hello, {name}", in the old style |
| `lib/routeAccess.ts` `dashboardPathFor` | Teachers go to `/teacher/dashboard`, admins who don't teach to `/admin/dashboard` |
| `components/app-shell/AppShell.tsx` | Same rule for the logo and Overview link |

So the admin dashboard is only seen by admins without the teacher role (seed: Pat Admin).
A teacher who is also an admin (seed: Dakota Reyes) never sees it.

## PA2. Data an admin can read today (all GET)

| Metric | Endpoint | Notes |
|---|---|---|
| Users by role | `GET /api/users/search?pageSize=1` | Response has `counts` per role and in total |
| Grading health | `GET /api/grading-runs/health` | Workers online, queued, running, oldest wait. Admin sees every course |
| Runs in a time range | `GET /api/grading-runs/summary` with `from` | Counts by status, median wait and grading time, top 5 failing steps |
| Recent runs | `GET /api/grading-runs?limit=` | Already used by the teacher dashboard |
| Errors and warnings | `GET /api/admin/logs/app?level=&from=&limit=` | Cursor pages, no total. A count can only say "100+" past one page |
| Failed requests | `GET /api/admin/logs/requests?status=5xx&from=&limit=` | Same limit |
| Logging settings | `GET /api/admin/logs/settings` | Request mode and retention days |
| Jobs | `GET /api/admin/jobs` | Each job's schedule, last run, next run |
| Grader configs and limits | `GET /api/grader-configs`, `/limits` | |

`GET /api/courses` returns an empty list for platform admins, so course, assignment and enrollment
totals were left out at first. Added later: `GET /api/courses/platform-totals` (platform admins only)
counts them across every course, archived ones included, for the second row of stat cards.

## PA3. Proposed layout

Same frame as the teacher dashboard: welcome card, four stat cards, main sections, right rail.

| Area | Content |
|---|---|
| Welcome | Date, "Welcome back, {name}!", one status sentence such as "All grading workers are online" or "2 grading runs failed this week" |
| Stat cards | Users (total, split by role) · Grading workers (online, queued, running) · Runs this week (graded, failed, failure rate) · Errors in the last 24 hours (app errors plus failed requests) |
| Main: Grading pipeline | Status bar for the week, median wait and grading time, link to Grading runs |
| Main: Failing steps | Top failing steps with failure rate and most common error, each linking to its filtered runs |
| Main: Recent errors | Latest five errors and warnings with source and time, linking to Logs |
| Rail: Jobs | Each job's last run pill and next run, link to Jobs |
| Rail: Platform settings | Read-only limits (time, memory, upload) and logging mode and retention, linking to where each is changed |
| Rail: Shortcuts | Users, Grader configs, Logs, Jobs |

The page has no write actions, only links. Each section loads on its own, so one failed request
leaves only that section empty, the same as the teacher dashboard.

## PA4. Open questions

1. Are these metrics and the PA3 layout right? Recommended: yes.
2. Show a "Platform overview" card on the teacher dashboard for teachers who are also admins,
   linking to `/admin/dashboard`? Recommended: yes. Otherwise they never see this page.
3. Show counts that fill a whole page of logs as "100+" instead of loading more pages?
   Recommended: yes, so the dashboard stays light.
4. Leave out course and enrollment totals until a backend endpoint exists? Recommended: yes.
5. Build on a new `redesign/admin-dashboard` branch from `redesign/admin-pages`? Recommended: yes.
6. Browser testing with GET requests only, as the seeded admin-only user and the teacher-admin?
   Recommended: yes. The page has no write actions.

## PA5. Review decisions and result

Decisions: all PA4 recommendations accepted. Built on `redesign/admin-dashboard`.

Built:
- `admin/dashboard/page.tsx` loads the ten GET requests from PA2 in parallel. Each failure only
  empties its own section.
- `AdminDashboardView` rebuilt with the PA3 layout, plus `AdminDashboard.module.css` for the
  pipeline bar, legend and rail details.
- Teacher dashboard: the container reads the profile, and the view shows a Platform overview card
  for platform admins.

Checked: typecheck, lint on changed files and production build pass. As the admin-only user: dark
and light at 1500px, and 375px with no overflow. As the teacher-admin: the Platform overview card
appears and links to the admin dashboard, which opens for them. No console errors. Only GET
requests apart from sign-in.

Not seen with data: the seed's grading runs are older than 7 days, there are no workers, and no
logs, so the pipeline bar, failing steps and recent errors were only seen empty.
