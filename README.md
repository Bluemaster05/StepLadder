# Senior Project

## Setup Instructions

### 1. Backend (Server)

1. Navigate to the server directory:

   ```bash
   cd server
   ```

2. Create a `.env` file from the example:

   ```bash
   cp .env.example .env
   ```

3. Fill in the `.env` file with your database credentials (PostgreSQL), and generate `JWT_SECRET` and `CSRF_SECRET` with the command shown in the file. The API won't work while they're blank.

4. Start the database service with Docker:

   ```bash
   docker compose up -d
   ```

5. (Optional) Seed the database — choose **one** of the following:

   - **Fresh DB with seed data:**

     ```bash
     yarn db:seed:fresh
     ```

     This uses the `medium` profile. Use `yarn db:seed:fresh:small` or `yarn db:seed:fresh:large` for less or more data. Every account's password is `password`. [docs/SeedData.md](docs/SeedData.md) lists the accounts and which one to log in as for each case.

   - **Fresh DB without seed data:**

     ```bash
     yarn db:schema:fresh
     ```

6. Start the development server:

   ```bash
   yarn start:dev
   ```

7. In another terminal, start the grading worker. It grades submissions and builds grader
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

## Graders

Student code runs in a container of its own, where it can't reach the grader, its tests or the
grade. The grader calls it with the `submission` import or command:

```python
from stepladder import submission

passed = submission.call("solution.py", "power", 2, 5) == 32
```

Each grader must pass the **grader check** in the playground. Until then its step shows "Needs
grader check" and submissions wait, without using an attempt. A teacher can instead let one step run
student code in the grader's container, where students can change their own scores.

- [docs/WritingGraders.md](docs/WritingGraders.md): write a grader, or convert an old one
- [TestProjects](TestProjects/README.md): complete graders in Python, TypeScript and Go, and one for a web service
- [docs/AgentAccess.md](docs/AgentAccess.md): let a coding agent build and test graders over MCP. Its
  guides are in [server/agent-docs](server/agent-docs), and [submission.md](server/agent-docs/submission.md)
  has every language
- [docs/GradingIsolation.md](docs/GradingIsolation.md): how it works inside

## Branches and CI

Branch off `develop` and open pull requests into it. `main` only gets releases: see [docs/Branching.md](docs/Branching.md).

Pull requests must pass the checks in [docs/CI.md](docs/CI.md), which also shows how to run them locally.

## Production

The simplest way is Docker: one command to install, one to update. See [docs/Deployment.md](docs/Deployment.md).

Teachers can move their own courses and labs from another server: see [docs/CourseTransfer.md](docs/CourseTransfer.md).

### Without Docker

Serve the client and API from one origin (e.g. nginx proxying `/api` to the API on `:4000` and everything else to Next.js on `:3000`) so the `SameSite=strict` cookies are sent.

1. In `server/.env`, set `NODE_ENV=production`, `CORS_ORIGIN` to the site's origin, `TRUST_PROXY=1` (sign-in limits count visitors by address, and without it they all share the proxy's), and `STORAGE_DIR` to an absolute path. Make new values for `JWT_SECRET` and `CSRF_SECRET`: the API won't start with short ones, or ones from this repo.
2. Build the server and apply migrations (never `schema:fresh` or the seeders in production):

   ```bash
   cd server
   yarn install && yarn build
   yarn mikro-orm migration:up
   ```

3. Build the client. `NEXT_PUBLIC_API_URL` is inlined at build time: leave it empty for a same-origin `/api`, or set the API's origin. `SITE_URL` is the site's public address, used for the links in `/llms.txt`; it is required when `NEXT_PUBLIC_API_URL` is empty. When running it, set `API_INTERNAL_URL` to where the client's server reaches the API (e.g. `http://127.0.0.1:4000`), so addresses like `/courses` redirect without loading a page first; without it, or `NEXT_PUBLIC_API_URL`, the browser does the redirect.

   ```bash
   cd client
   yarn install && NEXT_PUBLIC_API_URL= SITE_URL=https://labs.example.edu yarn build
   ```

4. Run the API (`yarn start:prod`), the grading worker (`yarn start:worker:prod`, needs access to the Docker socket, and outbound internet to build images from grader configs' setup and build commands) and the client (`yarn start`).
