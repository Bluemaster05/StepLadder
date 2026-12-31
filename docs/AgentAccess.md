# Agent access to the grading playground

Teachers develop graders with their own AI coding agents (Claude Code, Copilot, Cursor,
self-hosted agents). The agent writes the grader on the teacher's machine, then uses
StepLadder to test it on the real server: upload it, set the lab's config, run samples,
read results, and inspect the container.

## Status: built (all phases, one branch)

Where things are:

| Piece | Where |
| --- | --- |
| Tokens, guard, MCP server, upload links, docs and kit endpoints | `server/src/agent-access/` |
| Agent guides (markdown, served at runtime) | `server/agent-docs/` |
| Shell commands for agents | `SessionManager.exec` → sandbox route `POST /sessions/:id/exec` → `SandboxSessionsService.exec` |
| Coding agents page (tokens, setup, starter kit) | `/teacher/playground/agents` (`client/src/app/components/agent-access/`) |
| Admin switch | "Teachers' coding agents can use the playground" in the platform limits form |
| Migration | `Migration20261126144215` (`api_token`, `agent_access_enabled`, `agent_name` on runs and sessions) |

MCP tools: `get_grading_guide`, `list_labs`, `get_lab`, `create_lab`, `update_lab`,
`delete_lab`, `list_grader_images`, `list_grader_configs`, `push_grader`,
`create_upload_link`, `add_text_sample`, `update_sample`, `delete_sample`, `run_samples`,
`check_grader`, `get_run`, `list_runs`, `get_run_output`, `get_build_log`, `list_checkpoint_files`,
`read_checkpoint_file`, `diff_checkpoints`, `start_shell`, `get_shell`, `shell_exec`,
`change_stage`, `reset_shell`, `get_shell_build_logs`, `end_shell`. The guides are also MCP
resources (`stepladder://docs/<name>`) and plain URLs (`/api/agent-docs/<name>.md`,
`/api/agent-docs/llms.txt`). `run_samples` and `start_shell` keep student code in a container of its
own unless `isolated` is false (labs with "Allow Docker" can't). The `submission` guide says how to
write graders for that, and its examples run in `agentExamples.docker.spec.ts`. The client also has the index at `/llms.txt`, written on each
build by `client/scripts/generate-llms-txt.mjs`.

Environment (all optional):

| Variable | Used for | Default |
| --- | --- | --- |
| `PUBLIC_API_URL` | The MCP URL shown to teachers and in the kit; upload link URLs | `http://localhost:$PORT`; upload links use the request's host |
| `PUBLIC_APP_URL` | Lab links handed to agents | first `CORS_ORIGIN` |
| `SITE_URL` (client build) | Links in `/llms.txt`; required when `NEXT_PUBLIC_API_URL` is empty | `NEXT_PUBLIC_API_URL` |
| `AGENT_DOCS_DIR` | Where the guides are read from | `agent-docs` (relative to the working directory) |

### Watching the agent (added after the first build)

- Every MCP tool call is recorded in `agent_tool_call` (`Migration20261127032052`): token,
  tool, shortened arguments, the start of the reply, ok or error, and how long it took.
  The row is written when the call starts (shown as running) and filled in when the reply
  goes out (`WatchedTransport` in `mcp.controller.ts`). Uploads by one-time link are
  recorded too (`upload grader`, `upload sample`). Rows go with the log retention
  (prune-old-logs).
- A call belongs to a lab through its `labId`, its shell's lab (`sessionId`), or, for
  `create_lab`, the new lab. Calls about no lab (e.g. `get_grading_guide`) aren't shown.
- The lab page has an **Agent** tab (`AgentActivityView`) that checks for new calls every
  3 s (`GET /api/agent-access/labs/:labId/activity?after=&refresh=`). When a call that
  changed something finishes, the page reloads that part: the lab (settings, grader,
  samples, runs) or the shell. Unsaved Config edits are never overwritten; a snackbar
  offers to load the agent's settings instead.

Notes from building it:

- Tool calls wait for runs and shells by polling (1 s), at most 240 s, and send MCP progress
  notifications when the client asks for them. Default waits are under a minute because
  many clients time a tool call out at 60 s.
- `/api/mcp` has its own 4 MB JSON limit (`applyAgentBodyLimits`). Its parser must not be
  named `jsonParser`: Nest skips adding its own JSON parser when it sees one by that name,
  which silently broke every JSON route.
- `shell_exec` limits time inside the container (`timeout -s KILL`), so a slow command is
  killed without taking the container (and session) with it.
- Each tool call runs in a fresh MikroORM context, so a read after waiting sees new rows.

Original plan below.

## Shape

- **One MCP server inside the API**, at `/api/mcp` (Streamable HTTP, stateless, official
  `@modelcontextprotocol/sdk`). Nothing to install: teachers paste the URL and a token into
  their agent's MCP settings.
- **Personal access tokens** (`Authorization: Bearer slp_…`) authenticate it. OAuth later.
- **Playground only.** A token reaches the teacher's own labs, samples, runs and shells.
  It never touches courses, assignments, students, submissions or real grader configs.
  Putting a lab's settings onto an assignment stays a human step in the web app.
- **Tool handlers call the existing services** (`LabsService`, `SandboxSessionsService`)
  with the token's owner as the user, so ownership checks and limits stay in one place.
- **Docs for agents** live in the repo and are served both as MCP resources and plain URLs.

## Decisions (defaults until Logan says otherwise)

| Question | Default |
| --- | --- |
| Can a token create and delete labs? | Yes, its owner's labs only (labs are cheap and isolated). |
| Who can make tokens? | Teachers only, like the playground. |
| Token lifetime | Teacher picks 30 / 90 days / 1 year; default 90. No never-expiring tokens. |
| Tokens per teacher | At most 10. |
| Admin control | Platform setting `agentAccessEnabled` (on by default). Off = every token is refused. |
| Uploads | Small text graders as a file map in the tool call; anything else via a one-time upload link the agent uses with `curl`. |
| Shell for agents | Non-interactive `shell_exec` (command in, output out). No PTY over MCP. |
| npm CLI / local MCP | Not now. Maybe later for people who want a CLI. |

## Phases (one commit each, one PR)

### 1. Access tokens

Server
- `ApiToken` entity + migration: owner, name, `prefix` (first 8 chars, shown in the UI),
  `tokenHash` (SHA-256; the token itself is shown once and never stored), `createdAt`,
  `expiresAt`, `lastUsedAt`, `revokedAt`.
- Format `slp_` + 32 random bytes base64url. Look up by hash; compare in constant time.
- `ApiTokensService` + controller (cookie auth, teachers): list, create (returns the token
  once), revoke.
- `AgentTokenGuard` for MCP routes: hash → token row → not revoked, not expired, owner
  still a teacher, `agentAccessEnabled` on → builds the same `JwtPayload` the services use.
  Updates `lastUsedAt` at most once a minute. These routes are `@Public()` to the JWT guard
  and excluded from CSRF (no cookies involved).
- Request logs record the token id and name, so the logs page shows what an agent did.
- `agentAccessEnabled` on platform settings + the admin settings form.

Client
- "Agent access" section in the profile modal (or a small `/teacher/agent-access` page):
  list tokens with name, prefix, last used, expiry; create (shows the token once, with
  copy buttons); revoke. Container/presenter as usual.

### 2. MCP server, docs and lab tools

- Mount the SDK's Streamable HTTP transport on `/api/mcp` in stateless mode (a new server
  instance per request; no session state to lose on restart).
- Rate limit per token (e.g. 120 calls/minute); runs and shells keep their existing limits.
- **Docs** in `docs/agents/`: pipeline overview (setup → build → prepare → run, image
  layers, the workspace and `/opt/stepladder/grader`, the grader user, `out.json` format,
  report file, limits, what "Grader did not write out.json" etc. mean), a debugging guide
  (stages, checkpoints, shell), and a quick start. Served as MCP resources
  (`stepladder://docs/<name>`) and at `GET /api/agent-docs/<name>.md`, plus `/llms.txt`.
  Values that change (approved images, platform limits, default config) come from the
  code at request time, so the docs can't drift.
- Tools:
  - `get_grading_guide(topic?)`: the docs, for agents that don't read resources.
  - `list_labs`, `get_lab(labId)`: settings, grader file, samples with expected scores and
    latest results.
  - `create_lab(name, fromConfigId?)`, `delete_lab(labId)`.
  - `get_lab_config(labId)`, `update_lab_config(labId, settings)`: settings as JSON;
    validation errors come back as a list of `{ field, message }` from
    `checkGraderSettings`, not an exception, so the agent can fix and retry.
  - `list_grader_images`: the approved images and what each has.

### 3. Uploads

- `push_grader(labId, files: { path: content }[])`: text files only, size-capped (e.g.
  1 MB total); the server zips them and uses the existing grader upload path.
- `create_upload_link(labId, kind: 'grader' | 'sample', sampleName?)`: a one-time URL that
  expires in 10 minutes, kept in Redis. `POST /api/agent-uploads/:code` (no auth beyond
  the code) takes multipart `file`, with the same zip checks and size limits as the web
  upload. The tool's reply includes the exact `curl` command.
- `add_text_sample(labId, name, content, expectedScore?)`, `update_sample`, `delete_sample`.
- Replacing the grader uses the same "keep the old zip until unused" rule as the web app.

### 4. Runner tools

- `run_samples(labId, sampleIds?, waitSeconds = 120)`: queues runs and waits up to
  `waitSeconds` (max 300) by following the run rows / live output stream. Returns a short
  summary per run: status, score vs expected, error reason, feedback (as text), and the
  last ~4 KB of stdout/stderr. Runs not done by then come back with their ids.
- `get_run(labId, runId, waitSeconds?)`: the same summary, optionally waiting.
- `get_run_output(labId, runId, stream: 'stdout'|'stderr'|'report'|'raw_output', offset, limit)`:
  pages through full output, so big logs don't flood the agent's context.
- `list_runs(labId, sampleId?)`.
- `list_checkpoint_files(labId, runId, checkpoint)`, `read_checkpoint_file(...)`,
  `diff_checkpoints(labId, runId)`: what the grader changed in the workspace.
- Image build failures return the build log tail, since that's what the agent needs to fix.

### 5. Shell tools

- New sandbox route `POST /sessions/:id/exec` and API endpoint behind it:
  `{ command, timeoutSeconds ≤ 120 }` → `{ exitCode, stdout, stderr, truncated, timedOut }`.
  Runs as the grader user in the stage's folder (same as the terminals), output capped at
  64 KB each. The time limit is enforced in the container with `timeout -k 5 N sh -c …`, so
  a slow command doesn't kill the whole container the way the platform's own exec does.
- Tools: `start_shell(labId, sampleId, stage)` (waits until ready, returns the session),
  `shell_exec(sessionId, command, timeoutSeconds?)`, `change_stage(sessionId, stage)`
  (waits; RUN returns the run summary), `reset_shell`, `end_shell`, `get_shell`.
- A teacher watching the lab page sees the agent's session like their own (it is theirs):
  same stepper, and they can open a terminal into it.

### 6. Connecting an agent

- "Connect an agent" panel on the playground page: the MCP URL, a link to make a token,
  and copy-paste setup for Claude Code (`claude mcp add --transport http stepladder <url>
  --header "Authorization: Bearer …"`), VS Code Copilot (`.vscode/mcp.json`), Cursor, and
  "any MCP client".
- **Starter kit** download per lab: example grader matching the lab's image,
  `AGENTS.md` (workflow: edit → `push_grader` → `run_samples` → read results → fix; how to use
  the shell and checkpoints; links to the docs), `CLAUDE.md` (`@AGENTS.md`),
  `.github/copilot-instructions.md`, `.mcp.json` and `.vscode/mcp.json` without the token
  (read from an env var), and `lab.json` with the lab id.
- Runs and sessions started by an agent show "via agent: <token name>" in the Runner
  and Shell tabs.

## Security notes

- Tokens are bearer secrets: hashed at rest, shown once, revocable, expiring, with prefix
  and last-used shown so a leaked one can be spotted.
- Least privilege by design: only playground endpoints, only the owner's labs. The
  playground already keeps student data out of labs.
- Upload links are single-use, short-lived, and tied to one lab and one owner.
- `shell_exec` gives no more than the web terminal already does: the same sandboxed
  container, as the grader user, with the same session limits and reaper.
- Grader output returned to the agent is untrusted text; the docs tell agents to treat it
  as data.

## Testing

- Unit: token hashing/expiry, the guard, the upload-link store, output paging, exec
  argument building.
- E2e: token create/revoke/refused-after-revoke, MCP calls through the SDK's client
  transport against the test app (list, config validation errors, push, run with a mocked
  queue), upload links (expired, reused, wrong lab).
- Manual with Claude Code end to end: connect, build a small grader from scratch, fix a
  failing sample using the shell.

## Later

- OAuth 2.1 for the MCP server (agents sign in in a browser instead of pasting tokens).
- A `stepladder` CLI for people and CI.
- A Claude Code plugin with a "develop a grader" skill.
