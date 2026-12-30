# Keeping submissions apart from graders

**Not in use yet.** Grading and the playground still run the grader and the submission in one
container, as the same user, so a submission can rewrite its own results. This is the
replacement; the settings, the playground and the switch to it come in later pull requests.

## How it works

`GradingPair` (`server/src/submissions/gradingPair.ts`) starts two containers per run:

| | Grader container | Student container |
| --- | --- | --- |
| Image | Grader, setup or platform image | Setup or platform image. Never the grader image, which holds the tests |
| Files | Grader, input file, text answer | Submission only |
| Writes the results | Yes | Can't reach them |
| Network | As the config says | None, or the grader container's (`shareNetwork`) |
| Main process | `sleep` | A helper, as root, that starts commands as uid 1000 with no capabilities |

The two share a Unix socket on an in-memory Docker volume. In the student container it is
inside a folder only root can open. When the helper dies its container stops, and the grader's
command reports the run as lost.

## The `submission` command

On the `PATH` in the grader container. Paths are relative to the submission's folder.

```bash
submission run [--timeout 10] [--max-output 1048576] [--cwd DIR] [--env NAME=VALUE] [--status FILE] -- command
submission put teachers/case1.txt case1.txt
submission get [--max-size 10485760] result.txt result.txt
```

- `run` passes input, output (as it arrives) and the exit code through. It exits 124 when the
  command ran out of time and 125 when it couldn't be run.
- **A student's program can exit with any code**, so read `--status` to tell. `status` in that
  file is `running`, `exited`, `signaled`, `timedOut`, `notStarted` or `lost`. The student
  can't write to it.
- Output past the limit is thrown away and the program keeps going.
- For a server, use `--timeout none` in the background. Stopping the command stops the server.
- Everything the student left running is killed once no command is active.
- `run` reads its input like `ssh` does. In a `while read` loop, give it `</dev/null`.

## What it doesn't do

- What comes back is only what the student's code says. The grader has to compare values
  itself, and never import, compile or run files it gets back.
- Student programs can change each other's files, and see any input or file a grader sends.
- With `shareNetwork`, they can reach the grader's open ports, and take a port first.
- Both containers share the server's kernel.

## Tests

`gradingPair.docker.spec.ts` runs hostile submissions in real containers (see
[CI.md](CI.md) for the command). It first shows that each forged score works in one container,
so the tests can't pass because an attack was broken. Never run the helper script outside a
container: it kills every process it can.
