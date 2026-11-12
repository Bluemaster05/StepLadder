# Project Breakdown Description

This is a full-stack web application that allows students to submit and view assignments for their classes. It uses a RESTful API with authentication and authorization to secure the application.

## Architecture

- Frontend: React + TypeScript + Next.js
- Backend: Node.js + TypeScript + Nest.js + MikroORM

## Notable Libraries used

### Frontend


### Backend

# Repo Layout
- One Yarn 4 workspace (root `package.json`): `client/`, `server/`, `packages/grading-core/`, and `desktop/` (the future Electron app). Run `yarn install` from the root only; there are no per-folder lockfiles.
- `packages/grading-core` (`@stepladder/grading-core`) is the grading pipeline shared by the server and the desktop app: running a grader in Docker (`gradeRun`), grader config rules (`validateGraderConfig`, defaults, the config file format), image recipes and builds (`buildLayerImage`), and feedback sanitizing.
  - It must not depend on Nest, MikroORM or BullMQ. Callers own storage, queues and database writes: the server's `GradingWorker` loads the submission, calls `gradeRun`, then saves the result.
  - It logs through `getLogger`; the server routes that to Nest's logger (`useNestLoggerForGradingCore`).
  - New grading or config rules go in the core, not in the server, so the website and the desktop app can't drift apart.
  - Bump `GRADING_CORE_VERSION` (and the package's `version`) whenever a change could grade the same submission differently. The desktop app compares it with `GET /api/grading-core/version`.
- Server tests load the core from source (a vitest alias), so they don't need it built. The server's `build`/`start*` scripts build it first; `yarn dev:server` / `yarn dev:worker` at the root also rebuild it on change.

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