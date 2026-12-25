# Teacher analytics

Numbers about how a class is doing, at three levels. Only the teacher who owns the course can
see them.

| Page | Route (`/teacher/courses/:courseId/…`) | API |
|---|---|---|
| Course | `analytics` | `GET /courses/:id/analytics` |
| Assignment (Overview, Steps, Time, Students) | `assignments/:id/analytics` | `GET /assignments/:id/analytics`, `…/timeline`, `…/export` |
| Step | `assignments/:id/analytics/steps/:stepId` | `GET /steps/:id/analytics` |

To see them with realistic data, seed `medium` or `large`, log in as `dakota@example.com` and
open **Scripting Lab**.

## What is counted

- Students enrolled now, and published steps. Drafts, TAs and people who left don't count.
- Grades follow the step's grade policy and the teacher's overrides, and a student's
  extra attempts and own due date apply, like everywhere else.
- A step's "completed" moment is when the attempt that finished it was handed in, not when it
  was graded.
- On the course page, an assignment that isn't due yet only counts for students who finished it.
  Drafts and assignments that haven't opened yet are left out.
- **Stuck**: 3 or more attempts on a step without finishing it.
- **Fit** (discrimination): the correlation between a step's grade and the same students'
  grades on the other steps. Needs 8 students.
- **Findings** come from fixed rules in `findInsights`, each with a minimum number of students.

## Time on a step

`step_activity` has one row per student and step: active seconds before and after finishing,
visits, and when it was first and last open. The student's assignment page
(`useStepActivity`) sends the seconds once a minute while the page is visible and there was
some input in the last 3 minutes. Switching tabs or pages sends what
is left; closing the tab can lose up to a minute. Nothing about what they typed or clicked is
stored.

The time shown is the longer of:

1. the active time above, and
2. the time between opening the step and handing in, and between attempts. Gaps of over an
   hour count as time away.

The second one matters because many students write code in another program. It is also what
work from before tracking existed is estimated from. It misses time before the first thing a
student did, so those estimates read low, and a step with one submission and nothing before
it has no time at all.

### Cost

- Recording is one SQL statement per active student per minute. It also checks that the
  student may work on the step, so there are no other queries. It never adds more time than
  passed since the last call.
- Reading works everything out on request from short rows (no answers or feedback). A step's
  page also reads the feedback of its newest 2,000 graded attempts. The course page goes
  through its assignments one at a time.

## Code

| File (`server/src/analytics/`) | What it does |
|---|---|
| `analyticsData.service.ts` | Every query |
| `studentWork.ts` | One student on one step: state, grade, attempts, time |
| `assignmentAnalytics.ts`, `stepAnalytics.ts`, `courseAnalytics.ts` | Adds those up for each page |
| `feedbackThemes.ts` | Groups feedback lines students lost points with |
| `stats.ts`, `localTime.ts` | Statistics; days and hours in the reader's time zone |

The client's charts are in `client/src/app/components/analytics/charts/`, drawn with HTML and
SVG. `ChartCard` gives each one its title, legend, tooltip (`data-tip`) and number table. The
words are in `copy.ts`.
