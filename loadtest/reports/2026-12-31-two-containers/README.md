# Load tests, December 2026 (one or two containers)

What it costs to grade with **two containers**, one for the grader and one for the student's code,
instead of one container for both. The same server as in the [SSD tests](../2026-12-28-ssd/README.md)
(8 CPUs, 16 GB of memory, SSDs, Sysbox, Docker install).

Both rounds ran on the same version of the app, commit `ee3af17d`: `develop` with pull requests #134 and
#136 to #140, which weren't merged yet. In the one-container round every step had "Run student code in the
grader's container" on. Each round was 37 tests with the names and settings of December 28.

- [report.html](report.html): the charts, with December 28 and an idle server next to both rounds, and a
  table of every test. Download it and open it in a browser.
- `data.tar.gz`: everything recorded. `one` and `two` have a folder per test, and `lab-times.csv` has the
  runs on an idle server. Server addresses are replaced by `app-server` and `k6-server`.

```bash
mkdir -p new ssd
tar xzf data.tar.gz -C new && tar xzf ../2026-12-28-ssd/data.tar.gz -C ssd
python charts.py new ssd report.html
```

## One submission, idle server

Seconds in the grader, the middle of 10 runs, 1.5 CPU per container:

| Lab | One container | Two containers | Difference | December 28 |
| --- | --- | --- | --- | --- |
| Node (`js`) | 0.41 | 1.03 | +0.62 | 0.43 |
| Python (`python`) | 0.45 | 0.91 | +0.46 | 0.44 |
| TestProjects Python | 0.57 | 1.53 | +0.96 | |
| TestProjects TypeScript | 2.90 | 3.63 | +0.73 | |
| C (`compile`) | 4.28 | 5.49 | +1.21 | 4.33 |
| Docker with Postgres (`docker`) | 12.05 | 12.40 | +0.35 | 12.14 |
| TestProjects Go | 13.33 | 13.85 | +0.52 | |
| Project grader (`cryoerp`) | 22.21 | 21.15 | -1.06 | 22.25 |

`cryoerp` got faster because its two-container copy compiles the project once and tests a running server.
The old and converted graders gave the same scores on all 18 samples.

## Everybody hands in at once

Seconds from the first submission to the last grade:

| | Slots | One container | Two containers | Difference | December 28 |
| --- | --- | --- | --- | --- | --- |
| 60 students, mixed labs | 4 | 57 | 64 | +11% | 54 |
| | 6 | 46 | 54 | +17% | 44 |
| | 8 | 42 | 48 | +15% | 42 |
| 150 students, mixed labs | 4 | 132 | 156 | +18% | 132 |
| | 6 | 104 | 122 | +17% | 102 |
| | 8 | 96 | 113 | +17% | 91 |
| 24 Docker labs | 4 | 101 | 101 | 0% | 97 |
| 20 `cryoerp` projects | 6 | 95 | 93 | -2% | 94 |

## A normal class

How long submissions waited to start grading, typical and longest, with 6 slots:

| Students | One container | Two containers | December 28 |
| --- | --- | --- | --- |
| 40, the expected peak | 0 s, 10 s | 0 s, 0 s | 0 s, 0 s |
| 120 | 10 s, 37 s | 10 s, 36 s | 9 s, 28 s |
| 600 | 3.6 min, 4.9 min | 3.6 min, 4.6 min | 3 min, 4.3 min |

- **Pages, uploads, shells and memory** were about the same in both rounds.
- **Playground**: with 60 runs at once and 2 slots, the typical wait went from 5 s to 12 s. The samples
  are small, so the second container is a large part of the work.
- **Too much work**: with 1,500 students at twice normal speed, 1,285 submissions were graded instead of
  1,555.

6 grading slots, 3 playground slots, 2 CPU per grader and 6 shells are still a good choice.

## What else changed since December 28

- **Reading pages**: about 5 to 10% fewer requests a second once 1,600 or more people read at once, in
  both rounds.
- **Signing in**: with up to 80 sign-ins a second, about 1,600 were refused with "StepLadder is busy right
  now". On December 28 they all got in, but typically waited 2 s. This is the limit on password checks
  added on December 29.

## Errors

| Seen | Round | Cause |
| --- | --- | --- |
| One submission failed with 600 students | One container | Sysbox could not start the container |
| One Docker lab failed with 1,500 students | One container | Postgres took over 90 seconds to start |
| Up to 62 submissions in a class test have no grading run | Both | None were lost: the simulated professors graded them by hand while they waited |
| 4 to 79 refused requests in each class test | Both | Those checked in the log were nearly all 409 on a submission. December 28 had 15 to 183 |

## Read with care

- Most tests ran once. The bursts of 60 ran three times and the bursts of 150 twice.
- Two failed submissions are too few to say that one container is less reliable.
- The first two-container round was thrown away. k6 sends form fields in random order, and the app now
  refuses a submission whose file comes before `step_id`. `k6/browser.js` now sends the file last.
- The converted graders and the playground setting for two containers aren't in this repo's scripts,
  because `develop` can't run them until those pull requests are merged.
