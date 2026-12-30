// The load tests. TEST picks one; loadtest/README.md says what each is for.
//
//   k6 run -e TEST=class -e STUDENTS=40 -e PROFESSORS=2 main.js
import exec from 'k6/execution';
import { sleep } from 'k6';
import http from 'k6/http';
import { BASE, Browser, think } from './browser.js';
import { Professor, Student } from './people.js';
import { PlaygroundProfessor } from './playground.js';

const TEST = __ENV.TEST || 'class';
const number = (name, fallback) => Number(__ENV[name] || fallback);

const STUDENTS = number('STUDENTS', 40);
const PROFESSORS = number('PROFESSORS', 2);
const RAMP = __ENV.RAMP || '60s';
const HOLD = __ENV.HOLD || '10m';
/** How likely a student hands something in each round (a round is about 1.5 minutes). */
const SUBMIT = number('SUBMIT', 0.3);

// Professors using the playground, on their own or on top of a class. They are other people
// than the ones who watch the class
const RUNNERS = number('RUNNERS', 0);
const SHELL_USERS = number('SHELL_USERS', 0);
const playground = {
  ...(RUNNERS > 0 && {
    runners: { executor: 'per-vu-iterations', exec: 'runner', vus: RUNNERS, iterations: number('ROUNDS', 1), maxDuration: '30m', startTime: __ENV.PLAYGROUND_AFTER || '0s' },
  }),
  ...(SHELL_USERS > 0 && {
    shells: { executor: 'per-vu-iterations', exec: 'shellUser', vus: SHELL_USERS, iterations: 1, maxDuration: '30m', startTime: __ENV.PLAYGROUND_AFTER || '0s' },
  }),
};

const tests = {
  playground: {},
  // Classes working on a lab with their professors watching
  class: {
    students: {
      executor: 'ramping-vus',
      exec: 'student',
      startVUs: 0,
      stages: [{ duration: RAMP, target: STUDENTS }, { duration: HOLD, target: STUDENTS }],
      gracefulStop: '20s',
      gracefulRampDown: '20s',
    },
    ...(PROFESSORS > 0 && {
      professors: {
        executor: 'ramping-vus',
        exec: 'professor',
        startVUs: 0,
        stages: [{ duration: '10s', target: PROFESSORS }, { duration: RAMP, target: PROFESSORS }, { duration: HOLD, target: PROFESSORS }],
        gracefulStop: '20s',
        gracefulRampDown: '20s',
      },
    }),
  },
  // More and more people reading pages, until it can't keep up
  browse: {
    readers: {
      executor: 'ramping-vus',
      exec: 'reader',
      startVUs: 0,
      stages: (__ENV.STAGES || '100,200,400,600,800,1000').split(',').flatMap((target) => [
        { duration: '30s', target: Number(target) },
        { duration: __ENV.STAGE_HOLD || '60s', target: Number(target) },
      ]),
      gracefulStop: '10s',
      gracefulRampDown: '10s',
    },
  },
  // More and more sign-ins a second
  logins: {
    logins: {
      executor: 'ramping-arrival-rate',
      exec: 'loginOnly',
      startRate: 1,
      timeUnit: '1s',
      preAllocatedVUs: 200,
      maxVUs: 1500,
      stages: (__ENV.STAGES || '5,10,20,40,80').split(',').flatMap((target) => [
        { duration: '10s', target: Number(target) },
        { duration: '30s', target: Number(target) },
      ]),
      gracefulStop: '60s',
    },
  },
  // One person at a time on an idle server: what everything else is compared with
  baseline: {
    student: { executor: 'per-vu-iterations', exec: 'baselineStudent', vus: 1, iterations: 1, maxDuration: '30m' },
    professor: { executor: 'per-vu-iterations', exec: 'baselineProfessor', vus: 1, iterations: 1, maxDuration: '15m', startTime: __ENV.PROFESSOR_AFTER || '12m' },
  },
  // STUDENTS submissions at once, then waits for all of them: how fast grading goes
  batch: {
    batch: {
      executor: 'per-vu-iterations',
      exec: 'batch',
      vus: STUDENTS,
      iterations: 1,
      maxDuration: '40m',
    },
  },
};

export const options = {
  scenarios: { ...tests[TEST], ...playground },
  insecureSkipTLSVerify: true,
  // A VU is one person: they stay signed in and keep their connection between rounds
  noCookiesReset: true,
  discardResponseBodies: false,
  summaryTrendStats: ['count', 'avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  systemTags: ['status', 'error_code', 'scenario'],
  thresholds: thresholds(),
};

/** Names every endpoint in the summary, which only lists tags that a threshold mentions. */
function thresholds() {
  const result = {};
  for (const kind of ['api', 'page', 'asset', 'login', 'upload', 'playground']) result[`http_req_duration{kind:${kind}}`] = ['max>=0'];
  for (const grader of ['js', 'python', 'compile', 'docker', 'cryoerp']) {
    result[`grading_time{grader:${grader}}`] = ['max>=0'];
    result[`grading_queue_time{grader:${grader}}`] = ['max>=0'];
  }
  return result;
}

// This VU's person
let me = null;

function signIn(person) {
  if (me) return true;
  if (person.start()) me = person;
  else sleep(5);
  return me !== null;
}

export function student() {
  if (!signIn(new Student(personNumber(2000)))) return;
  me.work(SUBMIT);
}

export function reader() {
  if (!signIn(new Student(personNumber(2000)))) return;
  me.browse();
}

export function professor() {
  if (!signIn(new Professor(personNumber(34)))) return;
  me.teach();
}

let myNumber = 0;
function personNumber(people) {
  if (!myNumber) myNumber = (exec.scenario.iterationInTest % people) + 1;
  return myNumber;
}

const REPEATS = number('REPEATS', 5);

export function baselineStudent() {
  if (!signIn(new Student(1))) return;
  for (let i = 0; i < REPEATS; i++) me.browse();
  for (const kind of (__ENV.KINDS || 'js,python,compile,docker').split(',')) {
    for (let i = 0; i < REPEATS; i++) {
      const sent = me.submit(kind);
      if (sent) me.waitForGrade(sent);
      sleep(3);
    }
  }
}

export async function baselineProfessor() {
  if (!signIn(new PlaygroundProfessor(1))) return;
  for (let i = 0; i < 2; i++) me.teach();
  me.openPlayground('python');
  for (let i = 0; i < REPEATS; i++) me.flood(1);
  await me.useShell('idle', 60, 1, false);
}

export function runner() {
  if (!signIn(new PlaygroundProfessor(34 - ((personNumber(1000) - 1) % 17)))) return;
  me.openPlayground(__ENV.LAB || 'python');
  me.flood(number('CLICKS', 5));
}

export async function shellUser() {
  if (!signIn(new PlaygroundProfessor(17 - ((personNumber(1000) - 1) % 14)))) return;
  me.openPlayground(__ENV.SHELL_LAB || 'python');
  await me.useShell(__ENV.SHELL_WORK || 'idle', number('SHELL_SECONDS', 180), number('TERMINALS', 1), __ENV.RETRY === '1');
}

export function loginOnly() {
  const jar = http.cookieJar();
  jar.clear(BASE);
  const browser = new Browser();
  browser.write('POST', '/api/auth/login', {
    email: `load${String((exec.scenario.iterationInTest % 2000) + 1).padStart(5, '0')}@example.com`,
    password: 'password',
  }, 'login');
}

// The usual mix, but the same every time, so batches can be compared
const FIXED_MIX = 'js python js python compile js python docker js python js python compile js python docker js python compile docker'.split(' ');

export function batch() {
  const person = new Student(personNumber(2000));
  if (!person.start()) return;
  person.openLab();
  // Everyone hands in within the same few seconds
  think(0, 5);
  const sent = person.submit(__ENV.GRADER || FIXED_MIX[(myNumber - 1) % FIXED_MIX.length]);
  if (sent) person.waitForGrade(sent);
}

export function handleSummary(data) {
  return { [__ENV.SUMMARY || 'summary.json']: JSON.stringify(data) };
}
