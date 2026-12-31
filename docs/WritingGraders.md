# Writing a grader, and converting an old one

For teachers. Your grader is your own program, in any language. What changed is where the
student's code runs: in a container of its own, so it can't edit its grade, read your tests or
leave a fake result behind. Your grader asks for things to be run there, and gets the answers back.

## The three rules

1. **Never run, import or compile a student's file in your grader.** Use `submission`.
2. **Your grader does the comparing.** Don't believe output that says the tests passed.
3. **Compare with `==`** (`===`, `.equals`). A call that failed equals nothing. Don't write
   `if submission.call(...)`.

## A first grader

Students write `power` in `solution.py`. This `grade.py` is the whole grader:

```python
import json
import os
import sys

from stepladder import submission

with open(sys.argv[1]) as f:
    info = json.load(f)

tests = [(2, 5, 32), (3, 0, 1), (-2, 3, -8)]
passed = 0
for base, exponent, expected in tests:
    if submission.call("solution.py", "power", base, exponent) == expected:
        passed += 1

output = info["paths"]["output"]
os.makedirs(os.path.dirname(output), exist_ok=True)
with open(output, "w") as f:
    json.dump({
        "score": info["points"] * passed / len(tests),
        "feedbackHtml": f"<p>{passed} of {len(tests)} tests passed.</p>",
    }, f)
```

`stepladder` is already installed, as are the versions for JavaScript, TypeScript, Java, C#, F#, C
and C++. The grader and the student's code don't have to be in the same language. Other languages
use the `submission` command.

| To | Use |
| --- | --- |
| Call a function | `submission.call(file, function, arguments…)` |
| Run a program with input | `submission.run("python3 main.py", input="2 5\n")` |
| Start a web server | `submission.start("node server.js")`, with **Student network** set to the grader's |
| Give the student's code a file | `submission.put(from, to)` |
| Get a file it made | `submission.get(from, to)` |
| Read the uploaded files yourself | Turn on **Share submitted files with the grader**. Only read them, never run them |

[agent-docs/submission.md](../server/agent-docs/submission.md) has every language, servers, objects,
and all the ways a call can fail. [TestProjects](../TestProjects/README.md) has complete graders in
Python, TypeScript and Go, and one for a web service.

## Converting a grader

Submissions to steps marked **Needs grader check** wait, without using an attempt, until the grader
passes the check. You can still grade them by hand. For each step:

1. Open its grader in the **playground**, and add a sample that should get full marks, one that
   should get part, and one that crashes.
2. Change every place where the grader runs or imports student code. The table in
   [agent-docs/submission.md](../server/agent-docs/submission.md#converting-an-old-grader) lists the
   usual ones. A coding agent connected to the playground can do this for you.
3. Run all samples, with **Run student code in its own container** ticked. Compare the scores with the
   old ones.
4. **Run check** on the sample that should get full marks.
5. Save the lab to the step. Waiting submissions are graded within a minute or two. To grade older
   ones again, re-run them from **Grading runs**.

Things to look out for:

- A setup command also runs for the student's container. Packages their code needs go there; tests,
  answers and passwords never do.
- Hidden tests stay in the grader. Don't copy them next to the student's code.
- pytest or JUnit still work: run them in the grader, and have the tests use `submission.call`.
- Python tuples come back as lists, and objects of a student's own class don't come back at all. A
  small file that uses the object and returns plain values solves that.
- `NaN` and infinity can't come back as numbers.
- If a grader can't be converted, edit the step and tick **Run student code in the grader's container**.
  It then grades as it did before, but **students can change their own scores**, and the step is marked
  **Not tamper-resistant**. The rules above don't protect such a step.
- After any change to the grader or its config, submissions wait until you run the check and save again.
- With **Allow Docker**, the Docker daemon belongs to the grader. Never start a student's Compose file
  with it, since that can open the grader's folders. Building their `Dockerfile` is fine.

The check finds graders that still run student code. It can't tell whether your comparisons are
right, so read the three rules once more before you save.
