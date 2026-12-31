# Test projects

Four small autograded assignments for trying graders end to end: a **Python**, a
**TypeScript** and a **Go** lab, and a **web service** lab. Each has:

- `teacher/`: the grader a teacher zips and uploads on the step
- `students/full-pass/`: a correct submission
- `students/half-pass/`: about half right
- `students/fail/`: runs without errors but gets almost nothing right

All four work with the submission in a container of its own (see
[docs/GradingIsolation.md](../docs/GradingIsolation.md)): student code only runs through the
`submission` command or import, and the grader compares what comes back. Run them with **Run
student code in its own container** ticked, or pass the grader check first.

Each one uses the two kinds of one-time setup differently:

| Project | Setup command (on the grader config) | Build command (on the step) |
| --- | --- | --- |
| Python | Installs pip and pytest | Byte-compiles the grader |
| TypeScript | Installs the TypeScript compiler, for checking student files | `npm ci`, then compiles the grader with `tsc` |
| Go | Downloads the Go 1.23 toolchain | Compiles the grader program |
| Web service | None | None: Node.js 24 runs TypeScript as it is |

Both run with internet while the image is built. Grading runs have **no network**, so
everything the graders need is installed by these commands.

## Importing the configs

Each project has a `grader-config.json` (the app's export format). In the app, go to
**Grader configs → Import JSON** and pick one; it creates the config, notes included. The
notes give the step setup: the build command, which folder to zip as the grader file, and
the expected scores. Then make an autograded file-upload step using that config.

## Grader contract

All four use the same paths, so the configs differ only in the settings below:

| Setting | Value |
| --- | --- |
| Image | `node:20-bullseye`; `node:24-trixie` for TypeScript and the web service |
| Network access | No network access |
| Grader folder | `grader` |
| Student folder | `submission` |
| Input file | `grader/input.json` |
| Output file | `results/out.json` |
| Working directory | `.` |
| Unpack single-folder zips from inside | on |

Graders read `paths.grader`, `paths.output` and `points` from the input
file and write `{"score", "feedbackHtml"}`.

## Python: inventory

- **Student file:** `inventory.py` with `add_item`, `remove_item`, `total_value`, `low_stock`.
- **Grader:** `grade.py` runs `tests/test_inventory.py` with pytest (8 tests). pytest runs with the
  grader; the tests call the student's functions with `submission.call`.
- **Config:** time limit 120 s, memory 512 MB, command `python3 grader/grade.py grader/input.json`, setup command:

  ```
  curl -fsSL https://bootstrap.pypa.io/pip/3.9/get-pip.py -o /tmp/get-pip.py
  python3 /tmp/get-pip.py --no-cache-dir
  python3 -m pip install --no-cache-dir pytest==8.3.3
  rm /tmp/get-pip.py
  ```

  pip is used rather than `apt-get install python3-pytest` because Debian bullseye's security
  archive now returns 404 for some packages.
- **Step build command:** `python3 -m py_compile grade.py tests/test_inventory.py`

## TypeScript: text stats

- **Student file:** `textStats.ts` exporting `wordCount`, `mostCommonWord`, `capitalizeWords`, `isAnagram`.
- **Grader:** `src/grade.ts` and `src/tests.ts` (6 tests). The build compiles them to `dist/`.
  Each run calls the student's functions with `submission.call`, and runs `tsc` in the student's
  container to list type errors as feedback that doesn't cost points.
- **Config:** time limit 120 s, memory 512 MB, setup command `npm install -g typescript@5.6.3`,
  command `node grader/dist/grade.js grader/input.json`.
- **Step build command:** `npm ci --no-audit --no-fund && npm run build`

## Go: warm-up

- **Student file:** `solution.go` (package `solution`) with `Reverse`, `FizzBuzz`, `Max`, `WordFreq`.
- **Grader:** `cmd/grade` calls the student's functions (6 tests). There is no `submission` import
  for Go, so it runs `submission call --batch` and reads the JSON answers.
- **Config:** time limit 180 s, memory 256 MB, student memory 1536 MB (the student's code is
  compiled in the student's container, and Go's build cache lives in the in-memory `/tmp`),
  command `grader/bin/grade grader/input.json`, setup command:

  ```
  curl -fsSL https://go.dev/dl/go1.23.4.linux-amd64.tar.gz -o /tmp/go.tgz
  tar -C /usr/local -xzf /tmp/go.tgz
  rm /tmp/go.tgz
  ln -s /usr/local/go/bin/go /usr/local/bin/go
  go version
  ```

- **Step build command:** `GOTOOLCHAIN=local CGO_ENABLED=0 go build -o bin/grade ./cmd/grade`

## Web service: health check

- **Student file:** `server.js`, a web server on port 3000 that answers `/health` with 200 and
  anything it doesn't know with 404.
- **Grader:** `grade.mts` starts it with `submission.start` and sends the requests itself (2 checks).
- **Config:** time limit 60 s, memory 512 MB, student network "Same as the grader"
  (`studentNetwork: GRADER`), no setup command, command
  `node grader/grade.mts grader/input.json`.
- **Step build command:** none

## Making the zips

Zip the *contents* of each folder, not the folder itself, so the files sit at the top of the
zip. Wrapping them in a single folder also works because "unpack single-folder zips" is on.
Leave out `node_modules/`, `dist/` and `bin/`; the build command makes them. On Windows:

```bash
cd TestProjects/python/teacher && tar.exe -a -cf ../../python-teacher.zip *
```

Keep these files on LF line endings (`.gitattributes` here enforces it). The grading
container is Linux.

## Expected results

Out of 10 points:

| Submission | Python (8 tests) | TypeScript (6 tests) | Go (6 tests) | Web service (2 checks) |
| --- | --- | --- | --- | --- |
| `students/full-pass` | 10 (8/8) | 10 (6/6) | 10 (6/6) | 10 (2/2) |
| `students/half-pass` | 5 (4/8) | 5 (3/6) | 5 (3/6) | 5 (1/2) |
| `students/fail` | 0 (0/8) | 0 (0/6) | 0 (0/6) | 0 (0/2) |

What the half-pass and fail versions get wrong is noted in comments at the top of each file.

## Tested

`server/src/submissions/sampleGraders.docker.spec.ts` builds these images and grades all twelve in
real containers. It runs in CI when a sample or the grading containers change.
