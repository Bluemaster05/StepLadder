# What happens when a submission is graded

An **isolated** run has two containers: the grader's, described below, and the student's, which only
has the submission and the image from the setup command. The grader reaches it with `submission`
(see `submission`). Students' submissions are graded this way, and wait until the grader has passed
`check_grader`. The exception is a step whose teacher chose, in the web app, to run student code in the
grader's container: students can change their own scores there, and `submission` doesn't work. You can't
turn that on, so don't rely on it. A playground run with `isolated: false` does the same, to compare
with an old grader.
Every run goes through the same steps, in the playground and in real grading.

## 1. Image (setup and build)

The run needs a Docker image. It starts from the config's **image** (one of the approved
images; each also has `python3`, coreutils such as `timeout`, and a user with uid 1000).

- **Setup command** (optional, in the config): runs **as root**, with network, while an
  image is built. Use it to install system or language packages
  (`apt-get install -y …`, `pip install pytest`, `npm install -g jest`).
- **Build command** (optional, on the lab): runs **as the grader user** in
  `/opt/stepladder/grader`, with the grader zip unpacked there, while an image is built.
  Use it to compile the grader or install its own dependencies (`npm ci`, `javac`).
  Per-user installs (pip --user, npm -g, go, cargo) go under `/opt/stepladder/home` and
  are found at grading time.

Images are cached: the first run after changing either command (or the grader, when there
is a build command) builds them, which can take minutes. Later runs reuse them. A failed
build fails the run with the build's log (see `debugging`).

## 2. Workspace

A fresh, size-capped, in-memory folder at `/workspace`, owned by the grader user:

- the grader zip is unpacked into the config's **graderDir** (default `teachers/`), or
  copied from the image when there is a build command;
- the submission goes into **studentDir** (in an isolated run, into the student's container; the
  grader's only has a text answer, or a read-only copy with **shareSubmission**) (default `student/`): a zip is unpacked (a single
  top folder is unwrapped when **unwrapSingleFolder** is on), a single file keeps its name,
  and a text answer is written to **textAnswerFileName** (default `answer.txt`);
- an input file is written at **inputFilePath** (default `teachers/assignment.json`):

```json
{
  "points": 10,
  "studentWorkPath": "../student",
  "workspace": "/workspace",
  "paths": {
    "student": "/workspace/student",
    "grader": "/workspace/teachers",
    "input": "/workspace/teachers/assignment.json",
    "output": "/workspace/out/out.json",
    "report": null,
    "studentFile": null,
    "textAnswer": "/workspace/student/answer.txt"
  }
}
```

Read paths from this file rather than hard-coding them: they follow the config. The grader
may delete the file once it has read it; the grader user can't open any other copy.

## 3. Run

The config's **command** runs with `bash -c` in **workingDir** (relative to `/workspace`) as
the grader user (uid 1000), with `HOME=/tmp`, under the time and memory limits, and with
network only if **networkAccess** is `FULL`. stdout and stderr are kept (capped).
A run over its time limit is killed and fails as timed out. Whatever the command leaves running in
the background is killed when it exits (containers it started stop with the run).

When the config has **allowDocker**, the run's container is started with the Sysbox runtime,
a Docker daemon is started in it as root, and the config's **dockerImages** are loaded,
all before the command runs. The grader user can then use `docker`.

## 4. Result

After the command exits, the platform reads **outputFilePath** (default `out/out.json`):

```json
{ "score": 7.5, "feedbackHtml": "<p>3 of 4 tests passed.</p>" }
```

- `score`: a finite number ≥ 0, in points (`points` in the input is the total).
- Compare in the grader. The student's code can print anything and exit with any code.
- `feedbackHtml`: a string of HTML shown to the student. It is sanitized: scripts and
  event handlers are removed. Extra keys are ignored.
- The command must exit 0: a non-zero exit fails the run ("Grader exited with code N")
  even if out.json was written. Catch failures in the grader, give partial credit, and
  exit 0.
- A missing file, invalid JSON, or the wrong shape fails the run.

The optional **reportFilePath** is a plain-text report kept for staff only (not shown to
students), handy for detail you don't want in the feedback.

## Inside a shell

A shell runs the same container. Its steps:

| Step | What it is | Where commands run |
| --- | --- | --- |
| SETUP | just after the setup command, before the grader is added | `/` |
| BUILD | just after the build command, grader built in | `/opt/stepladder/grader` |
| WORKSPACE | workspace laid out, grader not run yet | `/workspace` |
| RUN | the grader has run (a lab run is recorded) | `/workspace` |

SETUP and BUILD only exist when the config has those commands.
