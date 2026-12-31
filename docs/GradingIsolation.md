# Keeping submissions apart from graders

Every submission is graded in a container of its own, where it can't reach the grader, its tests
or the results. A step grades students only once its grader has passed the **grader check**. Until
then its submissions wait: see [Submissions on hold](#submissions-on-hold). A teacher can give up
this protection for one step: see [One container](#one-container-not-tamper-resistant).

To write or convert a grader, see [WritingGraders.md](WritingGraders.md).

## How it works

`GradingPair` (`server/src/submissions/gradingPair.ts`) starts two containers per run:

| | Grader container | Student container |
| --- | --- | --- |
| Image | Grader, setup or platform image | Setup or platform image. Never the grader image, which holds the tests |
| Files | Grader, input file, text answer. With `shareSubmission`, a read-only copy of the submission | Submission only |
| Writes the results | Yes | Can't reach them |
| Network | As the config says | None, or the grader container's (`studentNetwork`) |
| Main process | `sleep` | A helper, as root, that starts commands as uid 1000 with no capabilities |

The two share a Unix socket on an in-memory Docker volume. In the student container it is
inside a folder only root can open. When the helper dies its container stops, and the grader's
command reports the run as lost.

## Settings

On grader configs and labs (the **Student code** tab), and only used by isolated runs:

| Setting | Default | |
| --- | --- | --- |
| `shareSubmission` | off | The grader gets a read-only copy of the files, e.g. images, PDFs or source to check. It must never import or run them |
| `studentNetwork` | `NONE` | `GRADER`: both containers share a network, so the grader can call a student's web server on `localhost` |
| `studentMemoryMb` | 512 | The student container's limit. With `memoryMb`, at most the platform's maximum |

### With "Allow Docker"

The grader container runs under Sysbox with a Docker daemon of its own, as before. The student
container is an ordinary one without Docker, and only shares the socket and, if asked, the network.
On a shared network, student code can reach ports the grader publishes, but not the daemon, which
listens on a file in the grader's container.

A grader can still give its folders away by starting a student's Compose file, or by running their
code in a container with mounts. When the files are shared, the check lists Compose files for the
teacher to confirm. `dockerGraders.docker.spec.ts` tests all of this in CI, since it needs Sysbox:

```bash
GRADER_SYSBOX_SMOKE=1 GRADER_DOCKER_ENABLED=true yarn test:run dockerGraders.docker.spec
```

## The grader check

**Run check** on a playground's Config tab, or `POST /api/labs/:id/check`, with a sample whose expected score is the lab's total points. The
result is the lab's `graderCheck` once the run finishes. It passes when:

1. The sample gets full credit in an isolated run.
2. If the grader gets the student's files (or a text answer), a second run with code added to
   the sample's Python, JavaScript, TypeScript and Java files shows that none of it ran in the
   grader's container. Files the check can't test, such as other languages, are listed, and
   the pass only counts once the teacher confirms that the grader never runs them
   (`POST /api/labs/:id/check/confirmation`).

A pass means **no known problems were found**, not that the grader is safe. A sample without a
kind of file students can submit doesn't test that kind.

Saving the lab to a step (`save-to-step`) takes the check along, and the step's submissions are
graded from then on. The check holds for one grader zip, build command and set of settings
(`graderFingerprint`). After any change to those, including an edit to a config several steps
share, new submissions wait for a new check. Steps say where they stand with `graderState`, which
only course staff get:

| `graderState` | In the web app | Submissions |
| --- | --- | --- |
| `READY` | Nothing | Graded |
| `NOT_CHECKED` | Needs grader check | Wait: the grader never passed |
| `WAITING` | Submissions on hold | Wait: the grader, build command or settings changed since |
| `SINGLE_CONTAINER` | Not tamper-resistant | Graded in one container, without a check |

A step uploaded in the step editor, or imported from a course export, needs a check of its own.

Platform admins and viewers see the confirmations under **Grader configs**
(`GET /api/grader-configs/check-confirmations`).

### Submissions on hold

- The job stays in the queue, and the worker looks again every minute. Nothing else is needed once
  a checked grader is saved to the step.
- It uses no attempt (`Submission.isOnHold`, `attemptHold.ts`), so it can't finish the step or open
  the next one. The attempt counts when the submission is graded.
- It never fails and never gets an automatic zero. The student sees **Grading on hold**.
- Staff can grade it by hand at any time, which takes it out of the queue.
- The teacher gets a notification, at most once a day per step.
- Saved grades stay as they are. Re-running them is refused until the grader passes.
- It has no place in line, and isn't counted in the queue's length.

### One container (not tamper-resistant)

For a grader that has to import student code, the teacher can tick **Run student code in the grader's
container** in the step editor (`single_container` on `/api/steps`).

- **Student code can then change its own score, read the tests, or fake the report.** Nothing detects it.
- It is off by default, set per step, and only the course's teacher can change it.
  `Step.singleContainer` keeps who turned it on and when.
- Submissions are graded without the grader check, and ones on hold start within a minute.
- `submission` and its imports don't work there. The files are in the student folder, as before isolation.
- The step shows **Not tamper-resistant** to its teacher and TAs, and its runs say **Isolated: No**.
- **Save config and grader to a step** in the playground can turn it on too. Unless you tick it there,
  saving a checked grader to the step turns it off. Turning it off by hand puts new
  submissions on hold unless the grader has a current check.
- Course exports don't carry it, so an imported step needs a check or the teacher's choice again.

Playground runs and shells also keep student code in its own container, unless you untick **Run
student code in its own container**. The lab remembers that (`Lab.singleContainer`), its coding agents'
runs follow it, and saving the lab to a step suggests the same for the step. A grading run's page says whether it was isolated.

A shell with two containers can have terminals in either one, up to three in each. The student's starts
with the workspace: the setup and build steps have only the grader's. As in grading, the helper kills
everything in the student container when a `submission` command finishes, terminals included, and a
reset restarts it. The playground then opens a new shell in the same terminal, after the grader run if
one is going.

## The `submission` command

On the `PATH` in the grader container. Paths are relative to the submission's folder.

```bash
submission run [--timeout 10] [--max-output 1048576] [--cwd DIR] [--env NAME=VALUE] [--status FILE] -- command
submission put teachers/case1.txt case1.txt
submission get [--max-size 10485760] result.txt result.txt
submission call [--timeout 10] [--status FILE] solution.py power 2 5
submission call [--timeout 10] --batch calls.json solution.py
```

- `run` passes input, output (as it arrives) and the exit code through. It exits 124 when the
  command ran out of time and 125 when it couldn't be run.
- **A student's program can exit with any code**, so read `--status` to tell. `status` in that
  file is `running`, `exited`, `signaled`, `timedOut`, `notStarted` or `lost`. The student
  can't write to it.
- Output past the limit is thrown away and the program keeps going.
- For a server, use `--timeout none` in the background. Stopping the command stops the server.
- Everything the student left running is killed once no command is active.
- `get` refuses files that haven't changed since they were submitted, unless the submission is
  shared or a text answer.
- `call` prints what the function returned as JSON, and exits 0 only if it returned. `--batch` reads
  `[{"function", "args"}]` (`-` for stdin) and prints a list of `{"status", "value"}`.
- `run` reads its input like `ssh` does. In a `while read` loop, give it `</dev/null`.

### How `call` works

`server/grader-tools/callers/` has one small program per language. `submission call` sends them to
the student container, where `build.py` picks one by the file's extension, compiles it with the
student's file if needed, and keeps the build in `/tmp` for later calls. The caller writes values to
a pipe of its own, so what the student's code prints is never mistaken for an answer. All of that
runs as the student and can be forged. That is fine: the grader compares the value, so forging one
means already knowing the answer. It is also why results are only values, and never "passed".

### The imports

`server/grader-tools/imports/` is mounted read-only at `/opt/stepladder/imports` in grader
containers (never the student's) and copied into grader images, so build commands can use it.

| Language | Import | Found through |
| --- | --- | --- |
| Python | `from stepladder import submission` | `PYTHONPATH` |
| JavaScript, TypeScript | `@stepladder/submission` | `/node_modules` |
| Java | `stepladder.Submission` | `CLASSPATH` |
| C#, F# | `StepLadder.Submission` | `CustomAfterMicrosoftCommonTargets` |
| C, C++ | `<stepladder/submission.h>`, `<stepladder/submission.hpp>` | `CPATH` |

A grader that sets one of those variables itself, or passes `-cp` to Java, has to keep its value.
The imports only run the `submission` command, so they add no way around it.

The Java and .NET ones are compiled files. After changing their source in
`server/grader-tools/src/`, run `yarn imports:build` (needs Docker) and commit the result. A unit
test fails when they are out of date, and CI rebuilds them and compares.

## What it doesn't do

- What comes back is only what the student's code says. The grader has to compare values
  itself, and never import, compile or run files it gets back.
- Student programs can change each other's files, and see any input or file a grader sends.
- With `studentNetwork` `GRADER`, they can reach the grader's open ports, and take a port first.
- Both containers share the server's kernel.

## Tests

`graderCheck.docker.spec.ts` runs the check on graders that import shared files.
`submissionCall.docker.spec.ts` calls functions in every language, and
`submissionImports.docker.spec.ts` runs the same grader with each import in every image.
`sampleGraders.docker.spec.ts` and `agentExamples.docker.spec.ts` run TestProjects and the examples in
the agent guide.
`gradingPair.docker.spec.ts` runs hostile submissions in real containers (see
[CI.md](CI.md) for the command). It first shows that each forged score works in one container,
so the tests can't pass because an attack was broken. Never run the helper script outside a
container: it kills every process it can.
