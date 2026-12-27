// Professors pushing the playground to its limits: many runs at once, and shells (terminals in
// a container) that sit idle, use all the CPU they get, or fill their memory.
import http from 'k6/http';
import { sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { WebSocket } from 'k6/websockets';
import { BASE } from './browser.js';
import { Professor } from './people.js';

const zips = {};
for (const kind of ['python', 'compile', 'docker']) {
  zips[kind] = { grader: open(`../build/grader-${kind}.zip`, 'b'), sample: open(`../build/${kind}.zip`, 'b') };
}
const CONFIGS = { python: 'Python', compile: 'Compile (C)', docker: 'Docker + Postgres' };

export const runWait = new Trend('playground_wait', true);
export const runTime = new Trend('playground_run', true);
export const runsRefused = new Counter('playground_refused');
export const runsFailed = new Counter('playground_failed');
export const shellStart = new Trend('shell_start', true);
export const shellLag = new Trend('shell_typing_lag', true);
export const shellsOpened = new Counter('shells_opened');
export const shellsRefused = new Counter('shells_refused');
export const shellsLost = new Counter('shells_lost');
export const terminalsRefused = new Counter('terminals_refused');

/** What a shell does once it's open. Each runs in the background, so typing can be timed. */
const SHELL_WORK = {
  idle: 'ls -la',
  cpu: 'for i in 1 2 3 4; do (while :; do :; done) & done',
  memory: '(head -c 2000M /dev/zero | tail > /dev/null; echo filler-ended) &',
};

export class PlaygroundProfessor extends Professor {
  /** A change that may be refused. Refusals are printed once: they are what the teacher sees. */
  attempt(method, path, body) {
    const token = http.get(`${BASE}/api/auth/csrf-token`, this.params('GET /api/auth/csrf-token', 'api')).json('token');
    const name = `${method} ${path.split('?')[0].replace(/\/\d+(?=\/|$)/g, '/:id')}`;
    const isForm = Object.values(body).some((v) => v && v.content_type);
    const headers = { 'X-CSRF-Token': token };
    if (!isForm) headers['Content-Type'] = 'application/json';
    const res = http.request(method, `${BASE}${path}`, isForm ? body : JSON.stringify(body), this.params(name, 'playground', { headers }));
    if (res.status >= 400 || res.status === 0) {
      let message = res.error;
      try {
        message = res.json('message');
      } catch (err) {
        // Not from the API
      }
      console.log(`${name} -> ${res.status} "${message}"`);
      return { ok: false, status: res.status };
    }
    return { ok: true, status: res.status, body: res.body ? res.json() : null };
  }

  /** The professor's lab with this kind of grader; made the first time. */
  openPlayground(kind) {
    const title = `Load ${kind}`;
    const [labs, configs] = this.read(['/api/labs', '/api/grader-configs']);
    let lab = labs.find((l) => l.name === title);
    if (!lab) {
      const config = (configs.items || configs).find((c) => c.name === CONFIGS[kind]);
      lab = this.attempt('POST', '/api/labs', { name: title, fromConfigId: config.id }).body;
      const file = (data) => http.file(data, 'files.zip', 'application/zip');
      this.attempt('PUT', `/api/labs/${lab.id}/grader`, { file: file(zips[kind].grader) });
      this.attempt('POST', `/api/labs/${lab.id}/samples`, { name: 'Sample', kind: 'ZIP', file: file(zips[kind].sample) });
    }
    const [detail] = this.read([`/api/labs/${lab.id}`]);
    this.labId = lab.id;
    this.sampleId = detail.samples[0].id;
  }

  /** Clicks Run `clicks` times, then watches until everything has finished. */
  flood(clicks) {
    const ids = [];
    for (let i = 0; i < clicks; i++) {
      const res = this.attempt('POST', `/api/labs/${this.labId}/runs`, {});
      if (res.ok) ids.push(res.body.items[0].id);
      else runsRefused.add(1);
      sleep(0.2);
    }
    const since = Date.now();
    let waiting = new Set(ids);
    while (waiting.size > 0 && Date.now() - since < 20 * 60_000) {
      sleep(2);
      const [runs] = this.read([`/api/labs/${this.labId}/runs`]);
      for (const run of (runs && runs.items) || []) {
        if (!waiting.has(run.id) || !run.finishedAt) continue;
        waiting.delete(run.id);
        const started = new Date(run.startedAt || run.finishedAt);
        runWait.add(started - new Date(run.queuedAt));
        runTime.add(new Date(run.finishedAt) - started);
        if (run.status !== 'GRADED') {
          runsFailed.add(1);
          console.log(`playground run ${run.status}: ${run.errorReason}`);
        }
      }
    }
  }

  /** Opens a shell and uses it for `seconds`. When there's no room, tries again as a person would. */
  async useShell(work, seconds, terminals, retry) {
    const until = Date.now() + seconds * 1000;
    let session = null;
    for (;;) {
      const at = Date.now();
      const res = this.attempt('POST', `/api/labs/${this.labId}/session`, { sampleId: this.sampleId });
      if (res.ok) {
        session = res.body;
        while (session && (session.status === 'STARTING' || session.status === 'CHANGING')) {
          sleep(1.5);
          session = this.read([`/api/sandbox-sessions/${session.id}`])[0];
        }
        shellStart.add(Date.now() - at);
        break;
      }
      shellsRefused.add(1);
      if (!retry || Date.now() + 30_000 > until) return;
      sleep(30);
    }
    if (!session || session.status !== 'READY') {
      shellsLost.add(1);
      console.log(`shell did not start: ${session && session.error}`);
      return;
    }
    shellsOpened.add(1);
    const left = Math.max(10, (until - Date.now()) / 1000);
    await Promise.all(Array.from({ length: terminals }, (_, i) => this.terminal(session.id, i === 0 ? SHELL_WORK[work] : 'ls', left)));
    const [after] = this.read([`/api/sandbox-sessions/${session.id}`]);
    if (after && after.status === 'ENDED') {
      shellsLost.add(1);
      console.log(`shell ended by itself: ${after.endReason} ${after.error}`);
    }
    this.attempt('DELETE', `/api/sandbox-sessions/${session.id}`, {});
  }

  /** One terminal: starts the work, then every 5 seconds times how long an echo takes. */
  terminal(sessionId, command, seconds) {
    const cookies = http.cookieJar().cookiesForURL(BASE);
    const Cookie = Object.keys(cookies).map((name) => `${name}=${cookies[name][0]}`).join('; ');
    return new Promise((resolve) => {
      const socket = new WebSocket(`${BASE.replace('https', 'wss')}/api/sandbox-sessions/${sessionId}/shell`, null, {
        headers: { Cookie, Origin: BASE },
      });
      socket.binaryType = 'arraybuffer';
      const bytes = (text) => new Uint8Array([...text].map((c) => c.charCodeAt(0))).buffer;
      let count = 0;
      let sentAt = 0;
      let text = '';
      let timer = null;
      socket.onopen = () => {
        socket.send(bytes(`${command}\n`));
        timer = setInterval(() => {
          if (sentAt) return;
          count += 1;
          sentAt = Date.now();
          // The shell adds it up, so the answer isn't just what was typed coming back
          socket.send(bytes(`echo pong$((${count}+1000))\n`));
        }, 5000);
        setTimeout(() => socket.close(), seconds * 1000);
      };
      socket.onmessage = (event) => {
        if (typeof event.data === 'string') {
          terminalsRefused.add(1);
          console.log(`terminal says: ${event.data}`);
          return;
        }
        text = (text + String.fromCharCode(...new Uint8Array(event.data))).slice(-2000);
        if (sentAt && text.includes(`pong${count + 1000}`)) {
          shellLag.add(Date.now() - sentAt);
          sentAt = 0;
        }
      };
      socket.onerror = (event) => console.log(`terminal error: ${event.error}`);
      socket.onclose = () => {
        // An echo that never came back counts as long as it was waited for
        if (sentAt) shellLag.add(Date.now() - sentAt);
        if (timer) clearInterval(timer);
        resolve();
      };
    });
  }
}
