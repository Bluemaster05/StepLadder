# Debugging a grader

## Read the run first

`get_run` gives the status, score vs expected, `errorReason`, the end of stdout and
stderr, and the feedback. `get_run_output` pages through the full stdout, stderr, report
or raw out.json.

| What you see | Likely cause |
| --- | --- |
| `Grader did not write out/out.json` | The command failed early, wrote somewhere else, or `outputFilePath` doesn't match. Check stderr. |
| `… is not valid JSON` / `must be {"score"…}` | out.json has the wrong shape; see `pipeline`. |
| Timed out | The command ran past `timeoutSeconds`. Look for a hang (input read, infinite loop) or raise the limit. |
| `Grader exited with code N` | The command exited non-zero. Read stderr; the grader should catch errors, still write out.json, and exit 0. |
| `submission: command not found`, `No module named 'stepladder'`, `Cannot find module '@stepladder/submission'` | The run wasn't isolated. Leave `isolated` on, and pass the grader check before using it on an assignment. |
| Students' submissions stay "on hold" | The step's grader hasn't passed the check, or changed since. Run `check_grader`, then ask the teacher to save the lab to the step. |
| `paths.student` is empty | Isolated runs keep the files in the student's container. Use `submission`, or `shareSubmission` to read them. |
| Every call is `loadError` | The student's file doesn't exist or can't be loaded. `message` says which; try `submission call` in a shell. |
| A server can't be reached | `studentNetwork` isn't `GRADER`, or the grader didn't wait for it. |
| Exit code 137 | Killed: usually out of memory (`memoryMb`) or the time limit. |
| `The setup command failed …` / `The build command failed …` | The image build failed. `get_build_log` shows why. |
| `Could not prepare the workspace` | The grader zip or sample is missing or unreadable; upload again. |
| Score differs from expected | Read the feedback and stdout; compare with the sample. |

## Look at the files

- `diff_checkpoints`: what the grader added, changed or removed in `/workspace`.
- `list_checkpoint_files` / `read_checkpoint_file`: the workspace as it was before or
  after the grader ran. Use "before" to confirm the grader and submission landed where you
  expect.

## Use a shell

`start_shell` opens a container on one sample (at WORKSPACE by default). Then:

- In an isolated shell, commands run in the grader's container. Use `submission run -- …` or
  `submission call …` to try the student's code.
- `shell_exec` runs a command as the grader user and returns its output, e.g.
  `ls -la teachers student`, `cat teachers/assignment.json`, `python3 -c 'import pytest'`.
- `change_stage` to `RUN` runs the grader in that workspace (a run is recorded), then
  inspect what it left. `reset_shell` lays the workspace out again.
- `change_stage` to `SETUP` or `BUILD` (when the config has those commands) to check what
  the image has before the grader is added.

Commands time out (default 30 s, at most 120 s). Shells end after 15 minutes without use,
or 60 minutes in all. Only one shell per teacher is open at a time: starting another ends
the old one. Call `end_shell` when done.

## Common mistakes

- Importing or running a student's file in the grader. Use `submission`.
- `if submission.call(...)`: compare with `==` instead.
- Counting `PASS` lines or trusting an exit code from the student's container.
- Hard-coding `/workspace/student/...` instead of reading `paths` from the input file.
- Writing out.json only on success: wrap the grading in try/except (or `trap`) and always
  write a result, with partial credit and an explanation.
- Printing secrets or answers into `feedbackHtml`: students see it.
- Relying on network at run time: runs have none unless `networkAccess` is `FULL`.
- Files written by root in the setup command that the grader user can't read.
- Shell scripts saved with Windows line endings (`bash\r: No such file`).
