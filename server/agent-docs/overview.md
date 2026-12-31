# StepLadder autograders: overview

StepLadder grades student work by running a **grader** the teacher writes inside a
Docker container. You are helping a teacher write and test that grader.

## The pieces

- **Grader**: a zip of the teacher's files (scripts, tests, data). It is unpacked into the
  container's workspace and a command from the **config** runs it.
- **Config**: the settings for a run: Docker image, command, time and memory limits,
  network access, where files go, and optional setup and build commands. See `config`.
- **Submission**: what a student hands in: a zip of code, one file, or a text answer.
- **`submission`**: the import (or command) a grader uses to run a student's code, which runs in a
  container of its own so it can't touch the grade. See `submission`.
- **out.json**: what the grader must write: `{"score": <number ≥ 0>, "feedbackHtml": "<html>"}`.
  The score is in points out of the assignment's total.

## The playground (where you work)

A **lab** is a grader being developed. It holds a config, the grader zip, and **samples**:
example submissions with the score the teacher expects. Nothing in a lab reaches students.

- **Runs** grade a sample as real grading would (with the student's code in its own container
  when `isolated` is on, the default for you), and keep the output, the
  score, the feedback, and **checkpoints** (the workspace before and after the grader).
- **Shells** keep a container open on one sample so you can look around, run commands,
  run the grader by hand, and step through setup → build → workspace → run.

When the grader works, the teacher saves the lab's settings as a grader config in the
web app and attaches it to an assignment. You can't do that step; tell the teacher.

## Your workflow

1. `get_lab` (or `create_lab`) to see the config, samples and latest results.
2. Read `submission`, then write the grader locally: student code only ever runs through
   `submission`, and the grader compares the answers. Upload it with `push_grader` (text files) or
   `create_upload_link` + `curl` (a zip, or anything binary or large).
3. Add samples: a correct answer, a wrong one, an edge case, one that crashes. Give each
   an expected score.
4. `run_samples`, read the results, fix, repeat until every sample scores as expected.
5. When something is unclear, `start_shell` on a sample and use `shell_exec`.
6. `check_grader` on a sample that should get full marks. Submissions to an assignment
   wait until its grader has passed, and again after any change to the grader or settings.

Other guides: `submission` (running student code; read it before writing a grader), `pipeline` (what happens in a run), `config` (every setting),
`debugging` (reading failures).
