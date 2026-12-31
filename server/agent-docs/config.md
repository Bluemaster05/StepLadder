# Grader config settings

Change them with `update_lab` (`settings` takes any subset; the rest stay). Paths are
relative to `/workspace` and can't leave it.

| Setting | Meaning |
| --- | --- |
| `image` | Docker image. Must be one of the approved images (`list_grader_images`). |
| `networkAccess` | `NONE` (default) or `FULL`. Only during the run; builds always have network. |
| `timeoutSeconds` | Time limit for the command. Capped by the platform. |
| `memoryMb` | Memory limit. Capped by the platform. |
| `setupCommand` | Optional. Runs as root when the setup image is built (install packages). Student code runs in this image too, so never put tests or secrets in it. |
| `command` | What runs the grader, with `bash -c`, as the grader user. It must exit 0. |
| `workingDir` | Folder the command runs in. `.` is `/workspace`. |
| `graderDir` | Where the grader zip is unpacked. |
| `studentDir` | Where the submission goes. |
| `textAnswerFileName` | File name for a text answer, inside `studentDir`. |
| `unwrapSingleFolder` | Unwrap a zip submission whose only entry is one folder. |
| `inputFilePath` | Where the input JSON is written (see `pipeline`). |
| `outputFilePath` | Where the grader must write out.json. |
| `reportFilePath` | Optional staff-only text report. Empty for none. |
| `recordActivity` | Record what the grader's processes did (an activity log). Slower. |
| `recordFileOpens` | Also record every file opened. Much slower; for debugging. |
| `allowDocker` | Give each run its own Docker daemon, so the grader can use `docker` and `docker compose` (see "Docker in runs"). Can't be combined with `recordActivity`. |
| `dockerImages` | Images loaded into that daemon before the grader starts, one per line (at most 5), by tag (`postgres:17`, not a digest), from a public registry or one the server's admin allows. Ignored, and cleared, when `allowDocker` is off. |
| `shareSubmission` | Isolated runs only: give the grader a read-only copy of the student's files, to read (source, images, PDFs). It must never import or run them. |
| `studentNetwork` | Isolated runs only: `NONE` (default), or `GRADER` to put the student's code on the grader's network, so the grader can call its web server on `localhost`. |
| `studentMemoryMb` | Isolated runs only: memory limit of the student's container (default 512). With `memoryMb`, up to the platform's cap. |

On the lab itself (not in `settings`):

| Field | Meaning |
| --- | --- |
| `buildCommand` | Optional. Runs as the grader user in `/opt/stepladder/grader` when the grader image is built. On an assignment this is set per step. |
| `totalPoints` | The `points` the grader is told (the step's total in real grading). |

## Docker in runs

With `allowDocker` on, Docker (daemon, CLI and Compose when the distro has it) is
installed in the setup image, and each run and shell starts its own Docker daemon before
the grader command. The grader user can run `docker` without sudo. Use it to start the
services a student's app needs, for example:

```bash
docker run -d --name db -e POSTGRES_PASSWORD=test -p 5432:5432 postgres:17
until docker exec db pg_isready -U postgres; do sleep 0.5; done
npx jest   # the app connects to localhost:5432
```

- List every image the grader starts in `dockerImages`. Runs with `networkAccess` `NONE`
  can't pull, so `docker run` only finds images that were loaded. The server downloads
  each image once and keeps it; the first run that needs an image waits for that. Use
  tags, not digests (`name@sha256:…`): images reach the run without their digests.
- Each image can be at most the platform's image size limit (`maxImageMb` in
  `list_grader_images`' limits). A larger one fails the run and says so.
- Starting the daemon and loading images happens before the time limit starts, but
  containers the grader starts count against the run's `memoryMb`. Give the run room
  (for example 1024 MB or more with Postgres).
- Images, containers and files written outside `/workspace` and `/tmp` are on disk, which
  is capped per run (10 GB unless the server sets another limit). A run over it is
  stopped and fails with a message saying so.
- Inner containers are removed with the run's container; nothing needs cleaning up.
- It only works on servers that run grading with Sysbox. Elsewhere, saving the setting
  fails with an error that says so.

- The daemon is the grader's. Student code can't use it, but with `studentNetwork` `GRADER` it
  can reach the ports the grader publishes on `localhost`, such as a database.
- To run a student's `Dockerfile`, turn on `shareSubmission`, list its base image in `dockerImages`,
  then build and run it. Its code stays in that inner container:

  ```bash
  docker build -t app student && docker run -d --memory 256m -p 8080:8080 app
  ```

- Never start a student's Compose file, and never give a container that runs student code a
  mounted folder, `--privileged`, `--network host` or the Docker socket. Each one lets it change its
  grade. Write the Compose file yourself and only build the student's image.
- A student's `.sql` file can run shell commands through `psql` (`\!`). Run `psql` inside the
  database's container (`docker exec -i db psql …`), never in the grader's.
- Keep database passwords for tests throwaway, and don't put answers in a database that student
  code can reach.

## Tips

- Keep `command` short and put logic in a script in the grader, e.g. `bash teachers/run.sh`.
- Install test frameworks with `setupCommand`, not at run time: runs have no network by
  default, and builds are cached.
- `submission.call` and `submission.run` stop after 10 seconds unless told otherwise, so the grader can
  still write out.json when a student's code hangs. Keep the total below `timeoutSeconds`.
- Raise `memoryMb` only when needed; the platform caps it.
