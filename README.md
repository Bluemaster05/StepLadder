# Senior Project

## Repository layout

The repo is one Yarn 4 workspace. Run `yarn install` once, from the repository root; it
installs every package and builds the grading core.

| Folder | What it is |
|---|---|
| `client/` | The Next.js website |
| `server/` | The Nest.js API and grading worker |
| `packages/grading-core/` | The grading pipeline (running graders in Docker, grader config rules, image builds), shared by the server and the desktop app |
| `desktop/` | The desktop app teachers will use to build and test graders on their own PC (not started yet) |

## Setup Instructions

### 1. Backend (Server)

1. From the repository root, install everything:

   ```bash
   yarn install
   ```

2. Navigate to the server directory:

   ```bash
   cd server
   ```

3. Create a `.env` file from the example:

   ```bash
   cp .env.example .env
   ```

4. Fill in the `.env` file with your database credentials (PostgreSQL).

5. Start the database service with Docker:

   ```bash
   docker compose up -d
   ```

6. (Optional) Seed the database — choose **one** of the following:

   - **Fresh DB with seed data:**

     ```bash
     yarn db:seed:fresh
     ```

     This uses the `medium` profile. Use `yarn db:seed:fresh:small` or `yarn db:seed:fresh:large` for less or more data. Every account's password is `password`. [docs/SeedData.md](docs/SeedData.md) lists the accounts and which one to log in as for each case.

   - **Fresh DB without seed data:**

     ```bash
     yarn db:schema:fresh
     ```

7. Start the development server:

   ```bash
   yarn start:dev
   ```

   This builds the grading core first. When you are also changing `packages/grading-core`,
   run `yarn dev:server` from the repository root instead: it rebuilds the core as you edit
   it and restarts the API (`yarn dev:worker` does the same for the worker).

8. In another terminal, start the grading worker. It grades submissions and builds grader
   images, so it needs Docker running. Building an image from a grader config's setup or
   build command also needs internet access on this machine.

   ```bash
   yarn start:worker:dev
   ```

### 2. Frontend (Client)

Open a **separate** terminal and navigate to the client directory:

```bash
cd client
```

Then start the Next.js development server:

```bash
yarn next dev
```

---

The app should now be running on `http://localhost:3000`.

## Production

Serve the client and API from one origin (e.g. nginx proxying `/api` to the API on `:4000` and everything else to Next.js on `:3000`) so the `SameSite=strict` cookies are sent.

1. In `server/.env`, set `NODE_ENV=production`, `CORS_ORIGIN` to the site's origin, and `STORAGE_DIR` to an absolute path.
2. Install from the repository root, then build the server (which builds the grading core
   first) and apply migrations (never `schema:fresh` or the seeders in production):

   ```bash
   yarn install
   cd server
   yarn build
   yarn mikro-orm migration:up
   ```

3. Build the client. `NEXT_PUBLIC_API_URL` is inlined at build time: leave it empty for a same-origin `/api`, or set the API's origin.

   ```bash
   cd client
   NEXT_PUBLIC_API_URL= yarn build
   ```

4. Run the API (`yarn start:prod`), the grading worker (`yarn start:worker:prod`, needs access to the Docker socket, and outbound internet to build images from grader configs' setup and build commands) and the client (`yarn start`).
