// What a browser running the web client sends: pages, API reads, CSRF tokens and token
// refreshes. Kept in step with client/src/lib (prefetchPageData.ts lists each page's requests).
import http from 'k6/http';
import { sleep } from 'k6';
import { Counter } from 'k6/metrics';

export const BASE = __ENV.BASE_URL;
const PASSWORD = 'password';
// Under 1 makes everyone faster than real people, so fewer VUs stand for more users
const THINK = Number(__ENV.THINK || 1);

export const failures = new Counter('failures');

export function think(min, max) {
  sleep((min + Math.random() * (max - min)) * THINK);
}

function check(res, name) {
  if (res.status >= 200 && res.status < 400) return true;
  failures.add(1, { status: String(res.status), code: String(res.error_code), endpoint: name });
  if (__ENV.VERBOSE) console.log(`${name} -> ${res.status} ${res.error} ${String(res.body).slice(0, 300)}`);
  return false;
}

/** Numbers in an address become :id, so each endpoint is one line in the results. */
function endpoint(path) {
  return path.split('?')[0].replace(/\/\d+(?=\/|$)/g, '/:id');
}

const BOUNDARY = '----stepladder-load-test';
const ascii = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));

/** A form with its file last, as browsers send it. k6 itself sends fields in random order, and
 * the API refuses a submission whose file comes before step_id. */
function multipart(body) {
  const isFile = (v) => typeof v === 'object' && v !== null && 'content_type' in v;
  const names = Object.keys(body).sort((a, b) => isFile(body[a]) - isFile(body[b]));
  const parts = names.flatMap((name) => {
    const value = body[name];
    const head = `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"`;
    if (!isFile(value)) return [ascii(`${head}\r\n\r\n${value}\r\n`)];
    return [
      ascii(`${head}; filename="${value.filename}"\r\nContent-Type: ${value.content_type}\r\n\r\n`),
      new Uint8Array(value.data),
      ascii('\r\n'),
    ];
  });
  parts.push(ascii(`--${BOUNDARY}--\r\n`));
  const whole = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole.buffer;
}

export class Browser {
  constructor() {
    this.loadedAssets = false;
    this.refreshedAt = 0;
    this.shellAt = 0;
    this.shell = null;
    this.pages = {};
  }

  params(name, kind, extra) {
    return Object.assign({ tags: { name, kind }, timeout: '60s' }, extra);
  }

  /** Several reads at once, like a page opening. Gives back each answer's JSON, or null. */
  read(paths) {
    this.keepSession();
    const responses = http.batch(
      paths.map((path) => ['GET', `${BASE}${path}`, null, this.params(`GET ${endpoint(path)}`, 'api')]),
    );
    return responses.map((res, i) => (check(res, `GET ${endpoint(paths[i])}`) ? res.json() : null));
  }

  /** A change: the client asks for a CSRF token before every one. */
  write(method, path, body, kind = 'api') {
    this.keepSession();
    const csrf = http.get(`${BASE}/api/auth/csrf-token`, this.params('GET /api/auth/csrf-token', 'api'));
    if (!check(csrf, 'GET /api/auth/csrf-token')) return null;
    const headers = { 'X-CSRF-Token': csrf.json('token') };
    const isForm = body !== null && Object.values(body).some((v) => typeof v === 'object' && v !== null && 'content_type' in v);
    headers['Content-Type'] = isForm ? `multipart/form-data; boundary=${BOUNDARY}` : 'application/json';
    const name = `${method} ${endpoint(path)}`;
    const res = http.request(method, `${BASE}${path}`, isForm ? multipart(body) : JSON.stringify(body || {}), this.params(name, kind, { headers }));
    this.shellAt = 0;
    return check(res, name) ? res : null;
  }

  /** The access token lasts 30 minutes. The real client refreshes after a 401. */
  keepSession() {
    if (this.refreshedAt && Date.now() - this.refreshedAt > 25 * 60 * 1000) {
      const res = http.post(`${BASE}/api/auth/refresh`, null, this.params('POST /api/auth/refresh', 'api'));
      check(res, 'POST /api/auth/refresh');
      this.refreshedAt = Date.now();
    }
  }

  /** The page from the web client. The first one also loads the scripts and styles. */
  page(path, params = {}) {
    const name = `PAGE ${endpoint(path)}`;
    if (this.loadedAssets) {
      // Later pages come as React Server Component data, once each: the router keeps them
      if (this.pages[path]) return;
      this.pages[path] = true;
      check(http.get(`${BASE}${path}?_rsc=k6`, this.params(name, 'page', { headers: { RSC: '1' } })), name);
      return;
    }
    const res = http.get(`${BASE}${path}`, this.params(name, 'page', params));
    if (!check(res, name)) return;
    const assets = [...new Set(String(res.body).match(/\/_next\/static\/[^"'\\ )]+\.(?:js|css|woff2)/g) || [])];
    http
      .batch(assets.map((a) => ['GET', `${BASE}${a}`, null, this.params('ASSET', 'asset', { responseType: 'none' })]))
      .forEach((asset) => check(asset, 'ASSET'));
    this.loadedAssets = true;
  }

  login(email) {
    this.page('/login');
    think(3, 10);
    const res = this.write('POST', '/api/auth/login', { email, password: PASSWORD }, 'login');
    if (res) this.refreshedAt = Date.now();
    return res !== null;
  }

  /** The sidebar's data, which the client reuses for 30 seconds. */
  appShell() {
    if (Date.now() - this.shellAt < 30_000) return [];
    this.shellAt = Date.now();
    return ['/api/app-shell'];
  }

  /** Opens a page: its document, its data, and the sidebar's if it's due. */
  open(path, reads) {
    this.page(path);
    const shell = this.appShell();
    const answers = this.read([...reads, ...shell]);
    if (shell.length > 0) this.shell = answers[answers.length - 1] || this.shell;
    return answers;
  }
}
