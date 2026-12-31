'use strict';
// The `submission` import for graders in JavaScript and TypeScript. index.d.ts describes it.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// More than the command ever passes on, which has limits of its own
const NO_LIMIT = { maxBuffer: Infinity };

class Failed {
  constructor({ status, error = null, message = null }) {
    this.status = status;
    this.error = error;
    this.message = message;
  }

  toString() {
    return `Failed(${[this.status, this.error, this.message].filter(Boolean).join(': ')})`;
  }

  toJSON() {
    return { failed: this.status, error: this.error, message: this.message };
  }
}

function limits({ timeout, maxOutput }) {
  const argv = timeout === undefined ? [] : ['--timeout', timeout === null ? 'none' : String(timeout)];
  if (maxOutput !== undefined) argv.push('--max-output', String(maxOutput));
  return argv;
}

function runArguments(command, status, options) {
  const argv = ['run', '--status', status, ...limits(options)];
  if (options.cwd !== undefined) argv.push('--cwd', options.cwd);
  for (const [name, value] of Object.entries(options.env ?? {})) {
    argv.push('--env', `${name}=${value}`);
  }
  argv.push('--');
  return argv.concat(typeof command === 'string' ? ['sh', '-c', command] : command);
}

function statusFile() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'submission-'));
  return path.join(folder, 'status.json');
}

function resultOf(stdout, stderr, file) {
  let status = { status: 'lost' };
  try {
    status = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    // The command was stopped before it could write one
  }
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
  if (status.status === 'running') status.status = 'stopped';
  return {
    stdout,
    stderr,
    status: status.status,
    exitCode: status.exitCode ?? null,
    signal: status.signal ?? null,
    timedOut: status.status === 'timedOut',
    duration: status.durationSeconds ?? null,
    stdoutTruncated: status.stdoutTruncated ?? false,
    stderrTruncated: status.stderrTruncated ?? false,
  };
}

function command(argv, options) {
  const done = spawnSync('submission', argv, { ...NO_LIMIT, ...options });
  if (done.error) throw done.error;
  return done;
}

function run(what, options = {}) {
  const file = statusFile();
  const done = command(runArguments(what, file, options), { input: options.input ?? '' });
  return resultOf(done.stdout.toString(), done.stderr.toString(), file);
}

class Running {
  #child;
  #output = { stdout: '', stderr: '' };
  #partial = '';
  #lines = [];
  #waiting = [];
  #ended = false;
  #result;

  constructor(argv, file) {
    this.#child = spawn('submission', argv, { stdio: ['ignore', 'pipe', 'pipe'] });
    for (const name of ['stdout', 'stderr']) {
      this.#child[name].setEncoding('utf8');
      this.#child[name].on('data', (text) => {
        this.#output[name] += text;
        if (name === 'stdout') this.#addLines(text);
      });
    }
    this.#result = new Promise((resolve, reject) => {
      this.#child.on('error', reject);
      this.#child.on('close', () => {
        if (this.#partial) this.#lines.push(this.#partial.replace(/\r$/, ''));
        this.#ended = true;
        this.#wake();
        resolve(resultOf(this.#output.stdout, this.#output.stderr, file));
      });
    });
    // Reported to whoever waits for the result
    this.#result.catch(() => {});
    this.#hold(false);
  }

  /** Whether Node.js should stay open for it: only while the grader waits for something. */
  #hold(open) {
    for (const part of [this.#child, this.#child.stdout, this.#child.stderr]) {
      if (open) part.ref();
      else part.unref();
    }
  }

  #addLines(text) {
    const lines = (this.#partial + text).split('\n');
    this.#partial = lines.pop();
    this.#lines.push(...lines.map((line) => line.replace(/\r$/, '')));
    this.#wake();
  }

  #wake() {
    while (this.#waiting.length > 0 && (this.#lines.length > 0 || this.#ended)) {
      this.#waiting.shift()(this.#lines.shift() ?? null);
    }
  }

  async #held(promise) {
    this.#hold(true);
    try {
      return await promise;
    } finally {
      this.#hold(this.#waiting.length > 0);
    }
  }

  get running() {
    return !this.#ended && this.#child.exitCode === null && this.#child.signalCode === null;
  }

  readLine(timeout = 10) {
    return this.#held(
      new Promise((resolve) => {
        let timer;
        const waiter = (line) => {
          clearTimeout(timer);
          resolve(line);
        };
        this.#waiting.push(waiter);
        if (timeout !== null) {
          timer = setTimeout(() => {
            this.#waiting.splice(this.#waiting.indexOf(waiter), 1);
            resolve(null);
          }, timeout * 1000);
        }
        this.#wake();
      }),
    );
  }

  get stdout() {
    const next = () => this.readLine(null);
    return {
      async *[Symbol.asyncIterator]() {
        for (let line = await next(); line !== null; line = await next()) yield line;
      },
    };
  }

  wait() {
    return this.#held(this.#result);
  }

  stop() {
    this.#child.kill('SIGKILL');
    return this.#held(this.#result);
  }
}

function start(what, options = {}) {
  const file = statusFile();
  return new Running(runArguments(what, file, { timeout: null, ...options }), file);
}

function callMany(file, calls, options = {}) {
  const input = JSON.stringify(calls.map(([name, args = []]) => ({ function: name, args })));
  const done = command(['call', '--batch', '-', ...limits(options), file], {
    input,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  if (done.stdout.length === 0) {
    // The command has said why, on stderr
    throw new TypeError('submission call could not be used this way');
  }
  return JSON.parse(done.stdout.toString()).map((result) =>
    result.status === 'returned' ? result.value : new Failed(result),
  );
}

function call(file, name, ...args) {
  return callMany(file, [[name, args]])[0];
}

function thrown(result) {
  return result instanceof Failed && result.status === 'threw' ? result.error : null;
}

function copy(argv) {
  const done = command(argv, { stdio: ['ignore', 'inherit', 'pipe'] });
  if (done.status !== 0) throw new Error(done.stderr.toString().trim());
}

function put(file, to) {
  copy(['put', file, to]);
}

function get(from, file, { maxSize } = {}) {
  copy(['get', ...(maxSize === undefined ? [] : ['--max-size', String(maxSize)]), from, file]);
}

exports.Failed = Failed;
exports.submission = { run, start, call, callMany, thrown, put, get };
