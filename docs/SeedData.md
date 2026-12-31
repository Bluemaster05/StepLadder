# Seed Data

The dev database seed creates teachers, courses, students, assignments and graded work,
so every screen and grading case can be tried without setting anything up by hand. This
page says how to seed, and **which account to log in as to see each case**.

Every account's password is **`password`**.

## Seeding

Run these from `server/`. Each one wipes the dev database and seeds it again:

| Command | Profile |
| --- | --- |
| `yarn db:seed:fresh` | `medium` (the default), or whatever `SEED_PROFILE` in `.env` says |
| `yarn db:seed:fresh:base` | `base` |
| `yarn db:seed:fresh:small` | `small` |
| `yarn db:seed:fresh:medium` | `medium` |
| `yarn db:seed:fresh:large` | `large` |

With `NODE_ENV=production`, only `base` works: the others add accounts with a public password.

You can also set `SEED_PROFILE=base|small|medium|large` in `server/.env` and use
`yarn db:seed:fresh` or `yarn db:seed`.

`yarn db:seed:base` seeds the `base` profile **without** wiping the database. It only
adds reference rows that are missing, so it is safe to run on a database with real data
(for example after deploying to a new environment).

| Profile | What you get | Use it for |
| --- | --- | --- |
| `base` | Only the reference data the app needs to work: one row per submission type and grading type, the app-default grader config and the platform limits. No users or courses. | A new or production database; register accounts yourself |
| `small` | `base`, plus Dakota's **Web Services** course with 6 students and a TA, plus an empty and a minimal course. Every grading case appears at least once. | Quick resets, demos of one feature |
| `medium` | `small`, plus three more teachers (Rivera, Chen, Okafor), a teacher with no courses, a past semester, a future semester, a 44-student class with analytics, about 80 users and 10 courses. | Everyday development (default) |
| `large` | `medium`, plus 150 generated students (`student001@` to `student150@`) spread across every current course, and 9 extra past-semester courses with randomized work. About 230 users, 19 courses and 2,600 submissions. | Long lists, rosters, dashboards, performance |

The large profile's random work is the same every time you seed: it uses a fixed seed.

`yarn mikro-orm seeder:run --class=SimilaritySeeder` adds a **Similarity Lab** course to any of
these but `base`, for trying similarity checks on every kind of class. See
[Similarity.md](Similarity.md).

### Grading without Docker

Seeded submissions already have their results: scores, feedback, stdout/stderr, reports,
activity logs and the full grading-run history. **You don't need the worker, Redis or
Docker to see them.** These results are real: they were produced by running each
grader and submission through the app's grading containers (see
[Changing the fixtures](#changing-the-fixtures)).

The grader and submission zips are also written to storage, so live actions work too:
re-running a failed submission, downloading files, or submitting new work (these need
the worker and Docker, as usual).

### Files the seed writes

- `server/storage/gradingfiles/seed-*.zip`, `storage/submissions/seed-*.zip` and
  `storage/activity-logs/seed-*.log.gz` back the seeded steps, submissions and runs.
  Re-seeding deletes the old `seed-*` files first. Your own uploads are left alone.
- `server/storage/seed-zips/` has every grader and student upload as a plain zip (or
  `.txt` for text answers), ready to upload by hand:
  - `graders/<grader>.zip`: upload as a step's grading file
  - `submissions/<grader>/<case>.zip` or `.txt`: submit as a student

  `yarn seed:zips` rebuilds this folder without touching the database.

## Accounts

### Staff

| Account | Name | Role | Courses |
| --- | --- | --- | --- |
| `platformadmin@example.com` | Pat Admin | Platform admin | None. Sees everything and edits the app-default grader config and platform limits. |
| `dakota@example.com` | Dakota Reyes | Teacher and platform admin | Web Services (Fall 2026), Web Services (Fall 2025, past), Scripting Lab *(medium+)*, Empty Course, Minimal Course |
| `rivera@example.com` | Maria Rivera | Teacher *(medium+)* | Intro to Programming, Data Structures |
| `chen@example.com` | Wei Chen | Teacher *(medium+)* | Software Engineering, Senior Project (Winter 2027, future) |
| `okafor@example.com` | Chidi Okafor | Teacher and platform admin *(medium+)* | Database Systems (set up, nothing published yet). Has the teacher view of their own course plus the admin pages (logs, all grading runs, app-default grader config). |
| `teacherviewer@example.com` | Terry Viewer | Teacher and platform viewer | None. Has the teacher view plus the read-only platform pages (Grader configs, Jobs, Logs, Performance, Storage, Feedback). |
| `studentviewer@example.com` | Sasha Viewer | Student and platform viewer | None. The student view plus the same read-only platform pages. |
| `newteacher@example.com` | Noel Newman | Teacher *(medium+)* | None: the empty state for a brand-new teacher |

### Students and TAs

TA is a per-course role: the same account can be a TA in one course and a student in
another.

| Account | Name | Profile | Courses (role) | What it shows |
| --- | --- | --- | --- | --- |
| `student@example.com` | Sydney Student | small | Web Services | Part-way through: 13 warm-up attempts (2s and 6s, then 10), waiting on a reflection grade and a check-off |
| `ta@example.com` | Toni Assistant | small | Web Services (**TA**), Intro to Programming (student) | TA view and check-off queue; also a student elsewhere |
| `alice@example.com` | Alice Anderson | small | Web Services, Intro to Programming | Top student: full marks, 110% extra credit capped to 10/10, check-offs approved and pending |
| `ben@example.com` | Ben Brooks | small | Web Services, Software Engineering | Partial credit and retries; **out of attempts** on the warm-up (13 of 13); below the minimum score on Function Drills |
| `carla@example.com` | Carla Castillo | small | Web Services | Failing work: syntax error, wrong file name, crash on load, wrong answers; **just meets the minimum score** on Function Drills |
| `dev@example.com` | Dev Desai | small | Web Services | **Grading errors**: a corrupt zip (then a good resubmission), and a server that never starts (**timeout**) |
| `emma@example.com` | Emma Evans | small | Web Services | Enrolled but has not started anything |
| `frank@example.com` | Frank Fischer | medium | Web Services, Software Engineering | Mostly waiting on staff: check-offs and a design doc awaiting review |
| `grace@example.com` | Grace Green | medium | Web Services | Steady full marks |
| `henry@example.com` | Henry Hughes | medium | Web Services | Reflection hand-graded **6/10**, so the next sequential step stays locked |
| `isla@example.com` | Isla Ivanova | medium | Web Services | Only read the intro step |
| `jack@example.com` | Jack Johnson | medium | Web Services | Has not started |
| `olivia@`, `peter@`, `quinn@example.com` | Olivia Ortiz, Peter Park, Quinn Quigley | medium | Web Services Fall 2025 (past) | A finished past semester |
| `kai@example.com` | Kai Kealoha | medium | Intro to Programming, Data Structures | Error, then **re-run by the teacher** to a full score |
| `lena@example.com` | Lena Lindqvist | medium | Data Structures (**TA**), Intro to Programming (student) | Partial credit (3 then 7 of 10) as a student; TA in another course |
| `mason@example.com` | Mason Miller | medium | Intro to Programming, Data Structures | Syntax error then perfect; a re-run to 10/20, then a perfect resubmission |
| `nora@example.com` | Nora Nguyen | medium | Intro to Programming, Data Structures | Stacks Lab **error still waiting for a re-run** (the fixed grader gives 20/20) |
| `omar@example.com` | Omar Osman | medium | Intro to Programming | One syntax error, 0 points |
| `priya@example.com` | Priya Patel | medium | Intro to Programming | Has not started |
| `sam@example.com` | Sam Silva | medium | Data Structures, Software Engineering | Stacks Lab **error still waiting for a re-run** (the fixed grader gives 10/20) |
| `tara@example.com` | Tara Thompson | medium | Data Structures | Missing class (0), then partial credit (10/20) |
| `wes@example.com` | Wes Walker | medium | Intro to Programming (**TA**), Software Engineering (**TA**) | TA in two courses, not a student anywhere |
| `rosa@example.com` | Rosa Romero | medium | Software Engineering, Senior Project | Everything approved; style check **output error**; enrolled in a future course |
| `uma@example.com` | Uma Usman | medium | Software Engineering, Senior Project | Design doc graded **14/20**, resubmitted and awaiting review |
| `victor@example.com` | Victor Vega | medium | Software Engineering | Check-off waiting; wrong file graded **0** with "please resubmit" |
| `xavier@`, `yara@`, `zane@example.com` | Xavier Xu, Yara Yilmaz, Zane Zimmerman | medium | Database Systems | Enrolled in a course with only hidden drafts and an assignment with no steps |
| `lab001@` … `lab044@example.com` | Generated | medium | Scripting Lab | Work that follows from how able and early each student is, for the analytics pages |
| `student001@` … `student150@example.com` | Generated | large | Spread across courses | Random but realistic work, for volume |

### Pending invites

From the `medium` profile, Dakota's **Web Services** course has invited two emails that have no account yet: `new.student@example.com` and `late.joiner@example.com`. They show as **Pending** on the course's Students page. Registering with either one adds that account to the course.

## Where to find each case

### Autograding results

| Case | Log in as | Where |
| --- | --- | --- |
| Full score | `alice`, `grace` | Web Services → JavaScript Warm-up / REST API Basics |
| Partial credit | `ben` (6/10, 10/20), `lena` (3, then 7 of 10), `tara` (10/20) | Warm-up, REST API Basics, Python Basics, Stacks Lab |
| Zero, student code crashed | `carla` (syntax error; `express` not installed), `omar` | Warm-up, REST API Basics, Python Basics |
| Zero, wrong file name in the zip | `carla` (`main.js` instead of `index.js`) | Warm-up |
| Score above the step's points, capped | `alice` (grader reports 11, step is worth 10) | Intro to Programming → Python Basics |
| Submission zipped inside a folder (unwrapped) | `dev`, 2nd attempt | Warm-up |
| Plain-text answer, right and wrong | `alice`, `ben`, `carla` | Warm-up → step 3 |
| Grader report file (staff only) | `rivera` | Python Basics runs (the "Python grader (report)" config) |
| Activity log (staff only) | `dakota` | REST API Basics runs (the "Web API grader" config) |

### Grading errors

| Error | Phase | Log in as | Where |
| --- | --- | --- | --- |
| "The submission is not a valid zip file" | PREPARE | `dev` / `dakota` | Warm-up, attempt 1 |
| "Grading timed out after 20 seconds" | RUN | `dev` / `dakota` | REST API Basics |
| "Grader exited with code 1" (teacher's grader bug) | RUN | `nora`, `sam` / `rivera` | Data Structures → Stacks Lab |
| "Grader output out/out.json is not valid JSON" | READ_OUTPUT | `rosa`, `uma` / `chen` | Software Engineering → Code Style Check |
| Grader never passed the grader check: a new submission waits ("Grading on hold") | n/a | any student in the course / `chen` | Software Engineering → Code Style Check |
| Teacher never uploaded a grader: submitting is refused | n/a | `alice` (or anyone in Intro) | Intro to Programming → Loops Practice |

### Grading-run history

| Case | Log in as | Where |
| --- | --- | --- |
| Error, then re-run by the teacher (run 1 SUBMISSION error, run 2 REGRADE graded) | `rivera` (or `kai`, `mason`) | Stacks Lab. Run 1 used the old, broken grader file, so it is flagged as run with an older grader. |
| Errors still waiting for a re-run | `rivera` | Stacks Lab: Nora and Sam. Re-run them and the fixed grader passes them (needs the worker and Docker). |
| A timeout to re-run | `dakota` | REST API Basics: Dev. Re-running it times out again after 20 seconds. |

### Manual grading and check-offs

| Case | Log in as | Where |
| --- | --- | --- |
| Check-off awaiting review (TA queue) | `ta`, `dakota` | Web Services → Checkoff Lab, REST API Basics step 3 |
| Check-off approved, by a TA or by the teacher | `alice` | Checkoff Lab steps 1 and 2 |
| Rich-text, plain-text and file-upload check-offs | `alice`, `ben`, `student` | Checkoff Lab (one step of each type) |
| Hand-graded below full points (step stays incomplete) | `henry` (6/10), `uma` (14/20), `victor` (0/20) | REST API Basics step 2; Team Charter step 2 |
| Re-submitted after a low grade, awaiting review | `uma` | Software Engineering → Team Charter step 2 |
| TA review queue across two courses | `wes` | Intro to Programming, Software Engineering |

### Steps, progression and attempts

| Case | Log in as | Where |
| --- | --- | --- |
| "Read only" step with nothing to submit (mark done) | `alice`, `isla` | Warm-up step 1, Function Drills step 2, Python Basics step 1 |
| Sequential: next step locked until this one is complete | `ben`, `henry` | REST API Basics, Checkoff Lab |
| Free order: any step, any order | anyone | JavaScript Warm-up, Python Basics |
| Out of attempts | `ben` (13 of 13), `carla` (2 of 2 on the quiz) | Warm-up steps 2 and 3 |
| Unlimited attempts | `ben` | REST API Basics step 1 |
| Minimum score not met, attempt left | `ben` (2/10, needs 6) | Web Services → Function Drills |
| Minimum score met exactly | `carla` (6/10) | Function Drills |
| Rich-text (TipTap) step instructions | anyone | REST API Basics step 2, Python Basics step 1 |
| Step with a smaller upload limit (5 MB) | `alice` | Checkoff Lab step 3 |

### Courses and assignments

| Case | Log in as | Where |
| --- | --- | --- |
| Hidden (draft) assignment: teacher sees it, students don't | `dakota` vs `student` | Web Services → Final Project (draft) |
| Published but not open yet, listed without its steps until then | `student` vs `dakota` | Web Services → Authentication Lab (opens in 3 days) |
| Published but not open yet, hidden from students until then | `student` vs `dakota` | Web Services → Caching Lab (opens in 10 days) |
| Past due vs due soon vs no due date | anyone in Web Services | Warm-up (3 weeks ago), REST API Basics (in 5 days), Database Systems → Course Overview |
| Past due but still takes late work vs closed by its due date | anyone in Web Services; `nora` | Warm-up; Data Structures → Stacks Lab |
| Course with no members | `dakota` | Empty Course |
| Course with only a title (no semester, year or number) | `dakota` | Minimal Course |
| Past semester | `dakota`, `olivia` | Web Services, Fall 2025 |
| Future semester, nothing published | `chen`, `rosa` | Senior Project, Winter 2027 |
| Published assignment with no steps | `xavier` / `okafor` | Database Systems → Course Overview |
| Teacher with no courses | `newteacher` | n/a |
| Cross-teacher student (two teachers' courses) | `alice`, `ben`, `sam` | n/a |
| Grader configs owned by a teacher | `dakota` (Web API grader, Python + pytest), `rivera` (Python grader) | Grader config settings |
| Config with setup and build commands (not used by a step yet) | `dakota` | Python + pytest (setup image) |

### Notifications

| Case | Log in as | Where |
| --- | --- | --- |
| Read and unread, with due dates | `student` | The bell in the top bar, and Notifications |
| Submissions waiting to be graded | `ta`, `dakota` | The bell |
| None yet | `emma` | The bell |

### Analytics

Log in as `dakota` and open **Scripting Lab** (44 students). [Analytics.md](Analytics.md) says what the numbers mean.

| Case | Where |
| --- | --- |
| Times estimated from submissions, since nothing was tracked | Shell Basics |
| A finished assignment with one step that is much harder and slower than the rest, and one with grading errors | Text Processing |
| An assignment under way: students stopped at a step, some not started, due in 2 days | Automation Project |
| Grades and trend across assignments | The course's Analytics page |

These attempts have made-up results and no grading runs behind them.

## Try it live

These need the API, the worker, Redis and Docker running.

1. **Re-run errors after a grader fix.** Log in as `rivera` and re-run Nora's and Sam's
   Stacks Lab submissions (or use "re-run failed"). They grade 20/20 and 10/20.
2. **Fix a broken grader.** Log in as `chen` and make a lab in the playground with
   `storage/seed-zips/graders/js-warmup.zip` and the sample `submissions/js-warmup/perfect.zip`.
   Run the grader check on it, save the lab to Code Style Check, then re-run Rosa's and Uma's
   submissions.
3. **Upload a missing grader.** Log in as `rivera` and do the same with `graders/py-basics.zip`,
   the "Python grader (report)" config and `submissions/py-basics/perfect.zip`. Save it to Intro to
   Programming → Loops Practice, then submit `submissions/py-basics/partial.zip` as `priya`.
4. **Submit any case yourself.** As `emma`, upload anything from
   `storage/seed-zips/submissions/js-warmup/` to the warm-up (e.g. `corrupt.zip` for an
   unpacking error) or `http-api/infinite-loop.zip` to REST API Basics for a timeout.
5. **Build a grader image.** As `dakota`, make a lab that uses the "Python + pytest (setup
   image)" config and the grader `graders/ds-stack-pytest.zip`, with the build command
   `python3 -m py_compile grade.py tests/test_stack.py`. Run the grader check on
   `submissions/ds-stack/perfect.zip` and save the lab to a new step.
   Saving queues the setup image (pytest, installed with internet) and the grader image;
   follow them on the config's Image panel. Then submit
   `submissions/ds-stack/partial.zip` as `student`: it grades 2/4 with no network, and a
   second submission doesn't install anything again. The worker host needs internet for
   the build.

## The fixtures

Everything lives in `server/seed-data/`:

```
seed-data/
  graders/<grader>/          grader source, zipped per step
  submissions/<group>/<case>/  student files, zipped per submission
  recorded/results.json      what each (grader, case) pair did when run for real
  recorded/activity/         activity logs from those runs
```

| Grader | Config | Checks | Cases (tests passed) |
| --- | --- | --- | --- |
| `js-warmup` | App default | Five functions in `index.js`, one test each | perfect (5/5), partial (3/5), mostly-wrong (1/5), syntax-error (0), missing-file (0), nested-folder (5/5), corrupt (unpack error) |
| `http-api` | Web API grader (20 s, activity log) | `app.js` handler served on localhost; weighted endpoint tests | perfect (10/10), partial (5/10), crash-on-load (0), infinite-loop (timeout) |
| `text-answer` | App default | Plain-text answer contains 404 | correct, verbose (correct), wrong |
| `py-basics` | Python grader (report) | Weighted tests on `solution.py` plus 1 extra-credit point | extra-credit (11/10, capped), perfect, partial (3/10), syntax-error (0), runtime-error (7/10) |
| `ds-stack` | Python grader (report) | `Stack` class | perfect (4/4), partial (2/4), missing-class (0) |
| `ds-stack-broken` | Python grader (report) | Same, with a typo | always exits 1 |
| `output-broken` | App default | Writes plain text to `out/out.json` | always an output error |
| `ds-stack-pytest` | Python + pytest (setup image), plus a step build command | `Stack` class, with pytest from the setup image | not recorded; for trying setup images by hand |

The `manual/` cases (`project-site`, `design-doc`) are uploads for check-offs and hand
grading; nothing grades them automatically.

Seed graders write `breakdown: { earned, possible }` to `out.json` next to `score`, so
the seeder can rescale a recorded result to any step's points. The app ignores the
extra field.

These graders run student code through `submission`, in a container of its own, so their steps
are seeded with a grader check that passed (`isolated: true` in `GRADERS`). A grader file uploaded
to a step without that check doesn't grade: submissions wait until it passes.
`output-broken` has no check, so its step shows "Needs grader check".

### Changing the fixtures

1. Edit or add files under `seed-data/graders/` or `seed-data/submissions/`. Register new
   ones in `server/src/seeders/support/fixtures.ts` (`GRADERS`, `CASES`, and `RECORDINGS`
   for each grader and case pair the seed uses).
2. Run `yarn seed:record` (needs Docker). This grades every recording in the real
   grading container and rewrites `seed-data/recorded/`. To record only some, pass part
   of the key: `yarn seed:record http-api`.
3. Commit `seed-data/recorded/` along with your changes. `src/seeders/support/fixtures.spec.ts`
   fails if a recording is missing or was made from older files.

Who gets what lives in `server/src/seeders/scenarios/`: `webServices.ts` (small and up),
`otherTeachers.ts` and `analyticsLab.ts` (medium and up), and `filler.ts` (large).
