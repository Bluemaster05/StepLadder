// Students and professors, and what they do in a class.
import http from 'k6/http';
import { sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { Browser, think } from './browser.js';

const zips = {};
for (const kind of ['js', 'python', 'compile', 'docker']) zips[kind] = open(`../build/${kind}.zip`, 'b');
// Real uploads often carry node_modules, images or a .git folder: a tenth are 5 MB. Every VU
// keeps its own copy, so only the three in ten who send it load it (VU 0 is k6 starting up)
const SENDS_BIG = __VU % 10 < 3;
zips.big = SENDS_BIG ? open('../build/js-big.zip', 'b') : null;

// A real project from a teacher, not kept in this repo: scripts/add-grader.sh adds its step.
// Most hand in the working one; some have bugs, and a tenth never answers one request
const PROJECT = __ENV.PROJECT || 'cryoerp';
const HAS_PROJECT = __ENV.HEAVY || __ENV.GRADER === PROJECT || __ENV.BASELINE_PROJECT;
const projectZips = HAS_PROJECT ? ['correct', 'partial', 'hang'].map((n) => open(`../build/${PROJECT}/${n}.zip`, 'b')) : [];
const PROJECT_MIX = [0, 0, 1, 0, 0, 0, 1, 0, 0, 2];
/** The first HEAVY students are a class that only hands in that project. */
const HEAVY = Number(__ENV.HEAVY || 0);

/** What students hand in, in percent. Most labs are plain Node or Python. */
const MIX = { js: 35, python: 35, compile: 15, docker: 15 };
const ONLY = __ENV.GRADER || null;

export const gradingTime = new Trend('grading_time', true);
export const queueTime = new Trend('grading_queue_time', true);
export const labRunTime = new Trend('lab_run_time', true);
export const submitted = new Counter('submissions_sent');
export const graded = new Counter('submissions_graded');
export const gradingErrors = new Counter('submissions_failed');
export const notGraded = new Counter('submissions_given_up');

const GIVE_UP_MS = 15 * 60 * 1000;

function pickKind() {
  if (ONLY) return ONLY;
  let n = Math.random() * 100;
  for (const kind of Object.keys(MIX)) {
    n -= MIX[kind];
    if (n < 0) return kind;
  }
  return 'js';
}

function chance(p) {
  return Math.random() < p;
}

export class Student extends Browser {
  constructor(number) {
    super();
    this.number = number;
    this.email = `load${String(number).padStart(5, '0')}@example.com`;
  }

  start() {
    if (!this.login(this.email)) return false;
    const [assignments] = this.open('/student/dashboard', ['/api/assignments', '/api/assignments/progress']);
    if (!assignments) return false;
    const lab = assignments.find((a) => a.title === 'Lab 2');
    this.lab = { id: lab.id, course: lab.course.id };
    return true;
  }

  openCourse() {
    const { course } = this.lab;
    this.open(`/student/courses/${course}`, [
      `/api/courses/${course}`,
      `/api/assignments?courseId=${course}`,
      `/api/assignments/progress?courseId=${course}`,
    ]);
    this.write('POST', `/api/courses/${course}/visit`, null);
  }

  openLab() {
    const { id, course } = this.lab;
    const [, , steps] = this.open(`/student/courses/${course}/assignments/${id}`, [
      `/api/courses/${course}`,
      `/api/assignments/${id}`,
      `/api/steps?assignmentId=${id}`,
      `/api/steps/progress/${id}`,
      `/api/assignments/${id}/attachments`,
    ]);
    if (steps) this.steps = steps;
    this.recordActivity(0);
  }

  /** The page reports time spent on the open step once a minute. */
  recordActivity(seconds) {
    if (this.steps) this.write('POST', `/api/steps/${this.steps[1].id}/activity`, { seconds });
  }

  submit(kind = this.number <= HEAVY ? PROJECT : pickKind()) {
    const step = this.steps && this.steps.find((s) => s.title === kind);
    if (!step) return null;
    let zip = kind === 'js' && !ONLY && zips.big ? zips.big : zips[kind];
    if (kind === PROJECT) zip = projectZips[PROJECT_MIX[(this.number - 1) % PROJECT_MIX.length]];
    const sent = this.write(
      'POST',
      '/api/submissions',
      { step_id: String(step.id), content: 'OFFICIAL_SUBMISSION', file: http.file(zip, 'work.zip', 'application/zip') },
      'upload',
    );
    if (!sent) return null;
    submitted.add(1, { grader: kind });
    this.read([`/api/steps/progress/${this.lab.id}`]);
    return { id: sent.json('id'), kind, at: Date.now() };
  }

  /** Watches the status every 2 seconds, as the page does, backing off while requests fail. */
  waitForGrade({ id, kind, at }) {
    let delay = 2;
    while (Date.now() - at < GIVE_UP_MS) {
      const [statuses] = this.read([`/api/submissions/status?ids=${id}`]);
      const status = statuses && statuses[0];
      delay = statuses ? 2 : Math.min(delay * 2, 15);
      if (status && status.isFinal) {
        gradingTime.add(new Date(status.finishedAt) - new Date(status.queuedAt), { grader: kind });
        queueTime.add(new Date(status.startedAt || status.finishedAt) - new Date(status.queuedAt), { grader: kind });
        (status.status === 'GRADED' ? graded : gradingErrors).add(1, { grader: kind });
        this.read([`/api/steps/progress/${this.lab.id}`]);
        return;
      }
      sleep(delay);
    }
    notGraded.add(1, { grader: kind });
  }

  /** One round of lab work: read, write code, usually hand it in, read the feedback. */
  work(submitChance) {
    if (chance(0.3)) {
      this.openCourse();
      think(3, 10);
    }
    this.openLab();
    think(30, 90);
    this.recordActivity(60);
    if (chance(submitChance)) {
      const sent = this.submit();
      if (sent) this.waitForGrade(sent);
      think(10, 40);
    }
    // A written answer for the professor to check off
    if (chance(0.05)) {
      const step = this.steps && this.steps.find((s) => s.title === 'checkoff');
      if (step) this.write('POST', '/api/submissions', { step_id: step.id, content: 'My answer. '.repeat(40) });
    }
  }

  /** Reading only: the pages, without handing anything in. */
  browse() {
    this.open('/student/dashboard', ['/api/assignments', '/api/assignments/progress']);
    think(3, 10);
    this.openCourse();
    think(3, 10);
    this.openLab();
    think(20, 60);
  }
}

export class Professor extends Browser {
  constructor(number) {
    super();
    this.email = `loadprof${String(number).padStart(3, '0')}@example.com`;
  }

  dashboard() {
    const today = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
    this.open('/teacher/dashboard', [`/api/teacher-overview/dashboard?today=${encodeURIComponent(today)}`]);
  }

  start() {
    if (!this.login(this.email)) return false;
    this.dashboard();
    const [assignments, labs] = this.read(['/api/assignments', '/api/labs']);
    if (!assignments) return false;
    this.assignments = assignments.filter((a) => a.title === 'Lab 2');
    this.playground = labs && labs[0] && labs[0].id;
    return true;
  }

  /** A round of what a professor does while a class works. */
  teach() {
    this.dashboard();
    think(5, 15);

    const lab = this.assignments[Math.floor(Math.random() * this.assignments.length)];
    const course = lab.course.id;
    this.open(`/teacher/courses/${course}`, [
      `/api/courses/${course}`,
      `/api/assignments?courseId=${course}`,
      `/api/courses/${course}/member/count`,
      `/api/grader-queue/counts?courseId=${course}`,
    ]);
    think(5, 15);
    const base = `/teacher/courses/${course}/assignments/${lab.id}`;
    this.open(base, [
      `/api/assignments/${lab.id}`,
      `/api/steps?assignmentId=${lab.id}`,
      `/api/steps/progress/${lab.id}`,
      `/api/assignments/${lab.id}/attachments`,
      `/api/grader-queue/counts?assignmentId=${lab.id}`,
      `/api/assignments/${lab.id}/students`,
      `/api/grading-runs/groups?by=step&assignmentId=${lab.id}&limit=100`,
    ]);
    think(10, 30);
    this.grade(base, lab.id);
    this.watchRuns(base, course, lab.id);
    if (chance(0.3)) {
      this.open(`${base}/analytics`, [`/api/assignments/${lab.id}/analytics`]);
      think(10, 30);
    }
    if (chance(0.3)) this.runPlayground();
  }

  grade(base, assignmentId) {
    const [, , queue] = this.open(`${base}/grader`, [
      `/api/assignments/${assignmentId}`,
      `/api/steps?assignmentId=${assignmentId}`,
      `/api/grader-queue?assignmentId=${assignmentId}&state=needs-grading&sort=recent&limit=50&openFirst=true`,
    ]);
    const attempts = queue && queue.first && queue.first.attempts;
    think(10, 30);
    if (attempts && attempts.length > 0) {
      this.write('PATCH', `/api/submissions/${attempts[0].id}`, { grade: 10, feedback_html: '<p>Good work.</p>' });
    }
  }

  /** The grading runs page asks again every 2 seconds while it's open. */
  watchRuns(base, course, assignmentId) {
    const scope = `courseId=${course}&assignmentId=${assignmentId}`;
    const runs = [`/api/grading-runs/health?${scope}`, `/api/grading-runs/summary?${scope}`, `/api/grading-runs?${scope}&limit=50`];
    this.open(`${base}/grading-runs`, runs);
    for (let i = 0; i < 10; i++) {
      sleep(2);
      this.read(runs);
    }
  }

  runPlayground() {
    if (!this.playground) return;
    const lab = `/api/labs/${this.playground}`;
    this.open(`/teacher/playground/${this.playground}`, [lab, '/api/grader-configs/limits']);
    think(5, 15);
    const at = Date.now();
    const res = this.write('POST', `${lab}/runs`, {}, 'api');
    if (!res) return;
    const id = res.json('items')[0].id;
    while (Date.now() - at < GIVE_UP_MS) {
      sleep(2);
      const [run] = this.read([`${lab}/runs/${id}`]);
      if (run && run.finishedAt) {
        labRunTime.add(new Date(run.finishedAt) - new Date(run.queuedAt));
        return;
      }
    }
  }
}
