# Project Breakdown Description

This is a full-stack web application that allows students to submit and view assignments for their classes. It uses a RESTful API with authentication and authorization to secure the application.

## Architecture

- Frontend: React + TypeScript + Next.js
- Backend: Node.js + TypeScript + Nest.js + MikroORM

## Notable Libraries used

### Frontend


### Backend

# Branch and Pull Request Rules
The full guide, including how to release, is [docs/Branching.md](docs/Branching.md).
- **`develop` is the default branch and where all work goes. `main` only holds releases.** Older docs, chats and branches may still say to branch from `main`; don't.
- **Start from the latest `develop`**: `git fetch origin`, then branch from `origin/develop`. If your worktree was made from `main` or an old commit, move to `origin/develop` before you change anything. Local `main` and `develop` are often far behind, so compare with `origin/develop`.
- **Open pull requests into `develop`** (`gh pr create --base develop`). To catch up, merge `origin/develop` into your branch, not `main`.
- **Never open a pull request into `main`, or merge one, unless the user asks for a release or a hotfix.** `main` needs an approval from someone other than the author. Don't approve it for them, and never change or work around the branch rules.
- **Don't leave branches behind.** GitHub deletes a branch when its pull request merges. If you close a pull request without merging, or push a branch that turns out not to be needed, ask the user whether to delete it. Don't push a branch you don't plan to open a pull request for.
- **Before deleting a branch**, check it is merged (`git merge-base --is-ancestor origin/<branch> origin/develop`). If it has commits of its own, ask first. Never delete `main` or `develop`.

# TypeScript Rules
- Never use `as any` for type assertions. Always use proper type casting or type guards.

# Frontend Architecture Rules
- Strictly follow the **Container / Presenter Pattern** detailed in [docs/FrontendArchitecture.md](file:///c:/Users/logan/Documents/GitHub/Senior-Project/docs/FrontendArchitecture.md):
  - **Containers (`page.tsx`)**: Handle route params, targeted data fetching (`load<Role><Page>Data`), state, and mutation callbacks. Never over-fetch data for unneeded roles (e.g. teachers fetching student step progress).
  - **Presenters (`src/app/components/<feature>/`)**: Pure UI components driven strictly by typed props and callbacks. Never import API clients or call endpoints directly inside presentational components.
  - Split diverging role layouts into dedicated presentational components (e.g., `Teacher<Feature>View`, `Student<Feature>View`, `Ta<Feature>View`) inside a feature folder with a shared `types.ts` and `index.ts`.

# Database Management Rules
- Never create or use manual/ad-hoc database manipulation scripts (e.g. standalone scripts in `src/scripts` that connect directly to PostgreSQL to run manual DDL/DML queries).
- Always use MikroORM's built-in systems for database schema changes and data seeding:
  - **Migrations**: Generate migrations using MikroORM CLI (`yarn mikro-orm migration:create`), review/edit the generated migration file, and apply via MikroORM (`yarn mikro-orm migration:up`).
  - **Seeders**: Use MikroORM seeders (`yarn db:seed` / `yarn db:seed:fresh` / `mikro-orm seeder:run`) located in `src/seeders/` for populating and seeding reference/initial data.
  - **Seed profiles**: `SEED_PROFILE=small|medium|large` (default `medium`) picks how much data is seeded. [docs/SeedData.md](docs/SeedData.md) lists the accounts and cases. After changing a grader or submission in `server/seed-data/`, run `yarn seed:record` (needs Docker) and commit `seed-data/recorded/`.

# Error Handling Rules
The full guide is section 8 of [docs/FrontendArchitecture.md](docs/FrontendArchitecture.md).
- **A failed load** shows `LoadError` with a retry, never the empty state.
- **A failed action** shows a snackbar that stays until dismissed (`actionErrors` in `client/src/lib/notifications.ts`), not a card in the page or `window.alert`.
- **A failed refresh** of data already on screen keeps the data and uses `useErrorSnackbar`.
- **Form problems** stay next to the field or submit button.

# Loading State Rules
The full guide is section 9 of [docs/FrontendArchitecture.md](docs/FrontendArchitecture.md).
- **Every new view that loads data ships with its skeleton**: pages, tabs, panels, dialogs, hover cards and rows that open. When you change a view's layout, change its skeleton to match.
- **While loading**, show the view's own layout with skeletons from `client/src/app/components/skeleton/`, the same size as what replaces them. Never "Loading..." text, a dash, `0` or the empty state.
- **Numbers and single lines** use `LoadingText`. **Tables** keep their headings and use `SkeletonTableRows`. For cards, lists and panels, reuse a `...Skeleton` component that already fits before writing one.
- **Loading again** with data already on screen keeps the data.
- **Check it** by holding the API's answers back (in Playwright, `page.route`) and comparing the page before and after they arrive. Nothing should jump.

# Lists, Pagination and Select Box Rules
Before you add or change an endpoint that returns a list, a view that renders one, or a select box, decide **how many rows it could have in a few years** (a class of 200, a teacher with 5 years of courses, thousands of submissions) and handle it. Test data is small, so an unpaged list always looks fine at first. The full guide is section 7 of [docs/FrontendArchitecture.md](docs/FrontendArchitecture.md).
- **Grows without limit** (submissions, runs, logs, users, anything platform-wide): page, filter, sort and search it **on the server**. Never return every row and filter in the browser. Use `PageQueryDto` / `pageOf` (`server/src/common/dto/page.dto.ts`) for page numbers, or a cursor with "Load more" for a feed (see `server/src/grader-queue/`).
- **Has a natural limit but can be long** (a course roster, a teacher's assignments): load it once and page it in the view with `usePagedList` and `Pager` from `client/src/app/components/pager/`. Add a search box when people look for one row.
- **Usually short** (course cards, usages): show the first few with a "Show all" button (`ShowMore`).
- **Select boxes** that can pass about 10 options use `SearchableSelect`, not a native `<select>`. If the options are platform-wide, search on the server as the user types (see `useAddStudents`).
- **Only need a number?** Add a count or summary endpoint. Don't load rows to count them, and don't make one request per row.
- **Never cut a list off silently.** If there is a limit, say so ("first 200 of 250") or give a way to see the rest.
- **Index** the columns a paged query filters and joins on. Postgres doesn't index foreign keys by itself, so add `@Index()` and a migration.
- **Check it with long data**: seed with `SEED_PROFILE=large` and look at the view on a phone and a desktop width.
- If a list really can't grow (enum values, steps in an assignment), leave it unpaged. When you finish, say which choice you made for each new list and why.

# Visual Check and Screenshot Rules
When you add a view, or noticeably change how one looks, check it in the running app and show it in your final summary. A view is anything the user can see: a page, tab, panel, modal, drawer, banner, card, or a new state of one. This is a standing request from the user to open the app in a browser and take screenshots, so you don't need to ask first. Skip it only when nothing visible changed.

**Before you stop or write the final summary:**
1. **Run the app** (setup is in [README.md](README.md)) and open the view with real data. [docs/SeedData.md](docs/SeedData.md) lists which account to log in as for each case.
   - If a dev server is already running, make sure it serves **your** checkout, not another worktree. If it doesn't, start yours on a free port, and set the API's `CORS_ORIGIN` to that client's address.
   - Don't wipe or reseed the user's dev database (`yarn db:seed:fresh*`, `yarn db:schema:fresh`) without asking. Use a separate database if you need different data.
2. **Look at it at both sizes**: desktop (1440x900) and mobile (390x844). Open every screenshot and look at it. Scroll through the whole view, and open any menu, modal or tab you added. If roles see different layouts, check each one you changed. If it loads data, look at it while loading too.
3. **Fix what looks wrong**, then take new screenshots at both sizes. Repeat until both are good. Look for:
   - sideways page scrolling, and content that is cut off or overlapping
   - text that is squashed, badly wrapped or hard to read
   - uneven spacing or alignment, and anything that doesn't match the rest of the app ([docs/DESIGNSPEC.md](docs/DESIGNSPEC.md))
   - buttons and links that are hard to reach or tap on mobile
   - broken images, stuck loading states and console errors
4. **Put the final screenshots in the summary**: one desktop and one mobile for each new or changed view, labeled with the view, size and account used. Embed them as images with absolute paths (`![Roster, mobile](/abs/path/roster-mobile.png)`), or attach them if your tool can't embed. They must show the finished code, so retake them after any later visual change.

Save screenshots outside the repo (a temp or scratchpad folder) and don't commit them. Stop any servers you started.

If you delegate the work, the subagent does this check and returns the screenshot paths. The agent that writes the final summary looks at them and includes them.

If you can't run the app or take screenshots, try to fix that first. If it still doesn't work, say in the summary that the view was **not visually checked** and why. Never imply that it was.

# Common Issues
- Api client gives error for url string. Or type errors on data from the api client: make sure that the schema.d.ts files is up to date from the server. Run `yarn openapi:generate` in the client project to update the schema. This requires the backend project to be running.

# User-Facing Copy Rules
- **Authoring model**: All user-facing UI text—including page subtitles, section subheadings, descriptions, helper text, empty states, banners, modals, tooltips, error/status messages, email templates, and server-supplied UI descriptions—must be written by **Gemini Neon**, never left in Claude Opus's prose style.
- **Delegate to Neon first**: If you are **not** Gemini Neon and your task adds or edits user-facing copy:
  1. Check whether a Gemini Neon model is available for delegation (e.g. via subagent / `delegate_task` / orchestrator capabilities).
  2. If available, spawn a Gemini Neon subagent to write or rewrite all user-facing copy for the feature before finishing.
- **Fallback marker when Neon is unavailable**: If no Gemini Neon model is available in your environment, write minimal, direct functional copy yourself AND place a `COPY-AUDIT` comment immediately above (or inline next to) every user-facing prose string or block you add/edit so it can be audited and replaced later:
  - In JSX (`.tsx`): `{/* COPY-AUDIT: <model-name> */}`
  - In TypeScript (`.ts`): `// COPY-AUDIT: <model-name>`
  - Example: `{/* COPY-AUDIT: claude-opus */}` or `// COPY-AUDIT: gpt-5`
  - **Never** remove a `COPY-AUDIT` marker unless Gemini Neon (or the user) has reviewed and approved/replaced the text.
  - To find all pending copy for audit: `rg "COPY-AUDIT:"` (or PowerShell `Select-String -Path client/src,server/src -Pattern "COPY-AUDIT:"`).
- **Copy style guidelines** (apply to all copy, including fallback drafts):
  - **Omit unnecessary subheadings**: Do not add a page subtitle or section subheading if the heading and visible controls are self-explanatory.
  - **No UI narration or lecturing**: Never narrate tabs/sections below the heading, explain how accordions/links/browsers work, or lecture admins on concepts like N+1 queries or Docker layers.
  - **No folksy filler or colon-splice walls**: Avoid phrases like "Make an account", "Only when run by hand", "Every so often", "This link works for X", "You get this email because of...", or multi-clause helper paragraphs. Keep helper text to one short sentence and include it only when stating a non-obvious constraint, side effect, or visibility rule.
  - **Brand casing**: Always write `StepLadder` (capital `L`) in user-facing copy (only the styled navbar/footer wordmark uses lowercase).
