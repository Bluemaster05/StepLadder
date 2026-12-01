# Grader config settings

Change them with `update_lab` (`settings` takes any subset; the rest stay). Paths are
relative to `/workspace` and can't leave it.

| Setting | Meaning |
| --- | --- |
| `image` | Docker image. Must be one of the approved images (`list_grader_images`). |
| `networkAccess` | `NONE` (default) or `FULL`. Only during the run; builds always have network. |
| `timeoutSeconds` | Time limit for the command. Capped by the platform. |
| `memoryMb` | Memory limit. Capped by the platform. |
| `setupCommand` | Optional. Runs as root when the setup image is built (install packages). |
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

On the lab itself (not in `settings`):

| Field | Meaning |
| --- | --- |
| `buildCommand` | Optional. Runs as the grader user in `/opt/stepladder/grader` when the grader image is built. On an assignment this is set per step. |
| `totalPoints` | The `points` the grader is told (the step's total in real grading). |

## Tips

- Keep `command` short and put logic in a script in the grader, e.g. `bash teachers/run.sh`.
- Install test frameworks with `setupCommand`, not at run time: runs have no network by
  default, and builds are cached.
- Give the grader its own time budget below `timeoutSeconds`, so it can still write
  out.json with partial credit when a student's code hangs (e.g. `timeout 20 python3 …`
  around each test).
- Raise `memoryMb` only when needed; the platform caps it.
