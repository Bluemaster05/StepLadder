# Running student code safely

Read this before you write a grader. The student's code runs in the **student container**, the
grader in the **grader container**, so student code can't reach the grader, its tests or out.json.
That only helps if the grader follows these rules:

1. **Never run, import, compile or load a student's file in the grader.** Use the `submission`
   import or command, which does it in the student container.
2. **Compare answers in the grader.** Ask the student's code for a value and compare it yourself.
   Never believe text or an exit code that says the tests passed: the student controls both.
3. **Compare with an operator for equality, and nothing else** (`==`, `===`, `.equals`). A failed
   call equals nothing. Don't use a result as a condition: `if call(...)` passes for any text.

Runs work this way when `isolated` is on (the default for `run_samples` and `start_shell`), and for
assignments whose grader passed the **grader check**. The `submission` command and import only
exist in those runs. The files are not in the grader container: `paths.student` is empty unless
`shareSubmission` is on, or the submission is a text answer.

## Call a function

The student wrote `solution.py`:

```python
def power(base, exponent):
    return base ** exponent
```

The grader can be in any language, whatever the student's is. The import is already installed:

```python
from stepladder import submission

passed = submission.call("solution.py", "power", 2, 5) == 32
```

```js
const { submission } = require('@stepladder/submission');

const passed = submission.call('solution.py', 'power', 2, 5) === 32;
```

```ts
import { submission } from '@stepladder/submission';

const passed = submission.call('solution.py', 'power', 2, 5) === 32;
```

```java
import stepladder.Submission;

boolean passed = Submission.call("solution.py", "power", 2, 5).equals(32);
```

```csharp
using StepLadder;

var passed = Submission.Call("solution.py", "power", 2, 5) == 32;
```

```c
#include <stepladder/submission.h>

int passed = submission_equals(submission_call("solution.py", "power", "[2, 5]"), "32");
```

```cpp
#include <stepladder/submission.hpp>
using namespace stepladder;

bool passed = submission::call("solution.py", "power", 2, 5) == 32;
```

F# uses the C# import, with `.Equals(32)`. TypeScript graders need `node:24-trixie` to run without
a build. For any other language, use the command (see "Without an import").

What can be called, by the student's file:

| File | Function | Notes |
| --- | --- | --- |
| `.py` | a function, or `Class.method` | |
| `.js`, `.mjs`, `.cjs`, `.ts` | an exported function, or `Class.method` | `.ts` needs `node:24-trixie` |
| `.java` | a static method: `method`, or `Class.method` | The class defaults to the file's name |
| `.cs` | a static method: `Method`, or `Class.Method` | The class defaults to the file's name. Uses the project's other `.cs` files when it needs them |
| `.c`, `.cpp` | a function; in C++ also `Class::method` when static | Only this file and what it includes. In C++, give overloads different names |
| `.go` | an exported or unexported function of the package | Needs Go in the setup command. A returned `error` counts as thrown |

Values are JSON: text, numbers, true and false, null, lists, and objects with text keys, at most
50 deep. So a tuple comes back as a list, and NaN, infinity, sets and objects of the student's own
classes come back as `unsupportedValue`. Compare floats with a tolerance, after checking that the
result is a number.

A call can end in other ways. In Python, `call` then returns a `submission.Failed`:

```python
from stepladder import submission

result = submission.call("solution.py", "power", 2, "x")
if isinstance(result, submission.Failed):
    print(result.status, result.error, result.message)
passed = submission.thrown(result) == "TypeError"
```

`status` is one of `threw`, `timedOut`, `notFound` (no such function), `badArguments`,
`compileError`, `loadError` (the file couldn't be loaded, or doesn't exist), `unsupportedValue`,
`exited`, `signaled`, `notStarted` and `lost`. `message` is written by or about the student's code: escape it
before you put it in `feedbackHtml`.

Each call starts a new program. To make many, use `call_many` (`callMany`, `CallMany`, or
`Submission.batch` in Java), which is much faster for loops of tests. One time limit then
covers all of them, and a crash also fails the calls after it.

## Objects, and arguments changed in place

A call can't return an object or show that a list was sorted in place. Write a small file in the
student's language that does it and returns plain values, put it in the submission, and call it:

```python
# steps.py, in the grader zip
from stack import Stack


def run(steps):
    stack = Stack()
    return [getattr(stack, name)(*args) for name, *args in steps]
```

```python
import os
from stepladder import submission

submission.put(os.path.join(paths["grader"], "steps.py"), "steps.py")
passed = submission.call("steps.py", "run", [["push", 1], ["push", 2], ["pop"]]) == [None, None, 2]
```

The student can read that file and change how it behaves, so keep the expected answers out of it.

## Run a program

```python
from stepladder import submission

result = submission.run("python3 main.py", input="2 5\n", timeout=5)
passed = result.stdout.strip() == "32"
```

Text goes to a shell in the submission's folder; a list (`["python3", "main.py"]`) goes to no shell.
The result has `stdout`, `stderr`, `status`, `exit_code`, `signal`, `timed_out` and `duration`.
`status` is `exited`, `signaled`, `timedOut`, `notStarted`, `lost` or `stopped`. Limits: 10 seconds and
1 MB of each output, unless you pass `timeout` or `max_output`.

Tools that read the student's files can run code from them (pytest runs `conftest.py`; ESLint,
Gradle, MSBuild and `make` run their config). Run those with `submission.run` too, and don't trust
what they report: use it as feedback, not for points. To grade with pytest or JUnit, run it in the
grader and let the tests use `submission.call`.

## Start a server

Set `studentNetwork` to `GRADER`, so the server is on the grader's `localhost`:

```ts
import { submission } from '@stepladder/submission';
import { setTimeout as sleep } from 'node:timers/promises';

const server = submission.start('node server.js');
let answer: Response | undefined;
for (let i = 0; i < 50 && server.running && !answer; i++) {
  answer = await fetch('http://localhost:3000/health').catch(() => undefined);
  if (!answer) await sleep(100);
}
const passed = answer?.status === 200;
await server.stop();
```

- Wait by asking the server, with a limit, as above. Output such as `Listening` is only a hint.
- `for await (const line of server.stdout)`, `readLine` (`read_line`, `ReadLine`) give output as it is
  printed. It is read in the background, so a program that prints a lot never waits for the grader.
- Check a wrong request too (a 404), or a server that says 200 to everything gets full points.
- Student code can reach any port the grader opens, and could take it first. Start a mock service
  before the student's code, and never serve answers or secrets from it.

## Use Docker

With `allowDocker`, the grader has a Docker daemon and student code doesn't. Start a database with
`docker run -p 5432:5432 …`, wait for it, then run the student's program with `studentNetwork` `GRADER`:
it finds the database on `localhost`. `config` covers this, and how to run a student's `Dockerfile`.
**Never start a student's Compose file**: it can mount the grader's folders.

## Files

`put` copies a grader's file into the submission. `get` copies a file the student's code **made** to
the grader; it refuses a file that was uploaded unchanged, and anything over 10 MB:

```python
from stepladder import submission

submission.run("python3 report.py")
submission.get("report.csv", "report.csv")
with open("report.csv", encoding="utf-8") as f:
    passed = f.readline().strip() == "name,total"
```

Read what you get as data (text, JSON, an image). Never unpickle, `eval`, import or run it.

To check the uploaded files themselves (source style, a PDF, an image), set `shareSubmission`. The
grader then has a read-only copy in `paths.student`. The grader check adds code to the shared files
to see whether the grader runs it.

## Without an import

`submission` is a command on the `PATH`, so any language can use it. Send the calls as JSON and read
the answers in the same order. In Go:

```go
package main

import (
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"
)

type answer struct {
	Status string `json:"status"`
	Value  any    `json:"value"`
}

func main() {
	cmd := exec.Command("submission", "call", "--batch", "-", "solution.py")
	cmd.Stdin = strings.NewReader(`[{"function": "power", "args": [2, 5]}]`)
	output, _ := cmd.Output() // Exits with 1 when a call failed; the answers say which
	var answers []answer
	if err := json.Unmarshal(output, &answers); err != nil {
		panic(err)
	}
	fmt.Println(answers[0].Status == "returned" && answers[0].Value == 32.0)
}
```

From a shell script:

```bash
submission call solution.py power 2 5   # prints 32; each argument is JSON, so text is '"abc"'
submission run --timeout 5 --status status.json -- python3 main.py
submission put teachers/case1.txt case1.txt
submission get report.csv report.csv
```

`submission call` prints one JSON value and exits with 0 only if the function returned. With `run`, a
student's program can exit with any code, so read `--status` to tell how it ended. In a `while read`
loop, give `submission run` `</dev/null`.

## Speed, memory and setup

- The student container has the config's image and **setup command**, but not the build command or
  the grader. Install packages the student's code needs with the setup command. Never put tests,
  answers or secrets there.
- `studentMemoryMb` limits the student container, and `memoryMb` the grader container.
- Compiled languages are compiled on the first call and reused. That isn't part of a call's time
  limit, but it is part of the run's.
- For a speed test, use `duration`. Students share a server, so allow for slower runs.
- Feedback that shows raw output or arguments shows students the hidden inputs.
- Everything the student's code left running is killed once no command or server is running.

## Converting an old grader

A grader written to run in one container with the student's code can't grade students until it is
converted: their submissions wait. (A teacher can let one step run the old way in the web app, but
students can then change their own scores. Convert the grader instead whenever you can.) It needs
these changes:

| Old | New |
| --- | --- |
| `import solution` / `require(studentFile)` / `importlib` | `submission.call("solution.py", …)` |
| `subprocess.run(["python3", studentFile])`, `child_process`, `ProcessBuilder` | `submission.run(…)` |
| `gcc`, `javac` or `dotnet build` on student files | Nothing for `call`; otherwise `submission.run("gcc …")` |
| pytest or JUnit tests that import the student's code | The same tests, using `submission.call` |
| Copying hidden tests next to the student's code | Keep them in the grader, and call from there |
| `open(paths["student"] + …)` to read source | `shareSubmission`, only to read |
| Student packages in the build command | The setup command |

Then run every sample, and run the grader check on one that should get full marks. A pass means that
no known problem was found, not that the grader is safe, so go through the three rules at the top as
well. The teacher saves the lab to the step.
