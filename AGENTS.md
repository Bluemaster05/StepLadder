# Project Breakdown Description

This is a full-stack web application that allows students to submit and view assignments for their classes. It uses a RESTful API with authentication and authorization to secure the application.

## Architecture

- Frontend: React + TypeScript + Next.js
- Backend: Node.js + TypeScript + Nest.js + MikroORM

## Notable Libraries used

### Frontend


### Backend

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
