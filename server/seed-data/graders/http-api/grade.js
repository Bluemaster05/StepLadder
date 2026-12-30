// REST API grader: the student's app.js exports handler(req, res) for Node's built-in http
// module. serve.js serves it in the student's container, and the requests are made and checked
// here. The config lets both share a network (studentNetwork), with no outside network.
const fs = require('fs');
const path = require('path');
const { submission } = require('@stepladder/submission');

const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const PORT = 3000;

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function writeResult(earned, possible, feedbackHtml) {
  fs.mkdirSync(path.dirname(input.paths.output), { recursive: true });
  fs.writeFileSync(
    input.paths.output,
    JSON.stringify(
      {
        score: Math.round((input.points * earned) / possible),
        feedbackHtml,
        breakdown: { earned, possible },
      },
      null,
      2,
    ),
  );
}

async function call(base, method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Not JSON; the test decides whether that matters
  }
  return { status: res.status, json };
}

const tests = [
  {
    name: 'GET /health returns 200 {"status":"ok"}',
    weight: 2,
    run: async (base) => {
      const r = await call(base, 'GET', '/health');
      return [
        r.status === 200 && r.json?.status === 'ok',
        `${r.status} ${JSON.stringify(r.json)}`,
      ];
    },
  },
  {
    name: 'GET /items returns 200 and an empty list',
    weight: 2,
    run: async (base) => {
      const r = await call(base, 'GET', '/items');
      return [
        r.status === 200 && Array.isArray(r.json) && r.json.length === 0,
        `${r.status} ${JSON.stringify(r.json)}`,
      ];
    },
  },
  {
    name: 'POST /items creates an item and returns 201 with its id',
    weight: 3,
    run: async (base, state) => {
      const r = await call(base, 'POST', '/items', { name: 'pen' });
      state.created = r.json;
      return [
        r.status === 201 && r.json?.name === 'pen' && r.json?.id !== undefined,
        `${r.status} ${JSON.stringify(r.json)}`,
      ];
    },
  },
  {
    name: 'GET /items/:id returns the created item',
    weight: 2,
    run: async (base, state) => {
      const id = state.created?.id ?? 1;
      const r = await call(base, 'GET', `/items/${id}`);
      return [
        r.status === 200 && r.json?.name === 'pen',
        `${r.status} ${JSON.stringify(r.json)}`,
      ];
    },
  },
  {
    name: 'GET /items/999 returns 404',
    weight: 1,
    run: async (base) => {
      const r = await call(base, 'GET', '/items/999');
      return [r.status === 404, `${r.status}`];
    },
  },
];
const possible = tests.reduce((sum, t) => sum + t.weight, 0);

async function main() {
  if (submission.run('test -f app.js').exitCode !== 0) {
    writeResult(
      0,
      possible,
      '<p><strong>app.js was not found.</strong> Your zip should contain app.js at the top level.</p>',
    );
    return;
  }

  submission.put(path.join(input.paths.grader, 'serve.js'), 'serve.js');
  const server = submission.start(`node serve.js ${PORT}`);
  // No time limit of its own: an app.js that never finishes loading uses up the config's
  const said = await server.readLine(null);
  if (said === 'no handler') {
    writeResult(
      0,
      possible,
      '<p><strong>app.js must export a <code>handler(req, res)</code> function.</strong></p>',
    );
    return;
  }
  if (said !== 'listening') {
    const problem = said?.startsWith('error ')
      ? said.slice(6)
      : 'It stopped before it was ready.';
    console.log(`Could not load app.js: ${problem}`);
    writeResult(
      0,
      possible,
      `<p><strong>Your app.js could not be loaded.</strong> Only Node's built-in modules are available (no npm packages).</p><pre>${escapeHtml(problem)}</pre>`,
    );
    return;
  }
  const base = `http://127.0.0.1:${PORT}`;

  let earned = 0;
  const state = {};
  const rows = [];
  for (const test of tests) {
    let ok = false;
    let detail = '';
    try {
      const [result, got] = await test.run(base, state);
      ok = result;
      if (!ok) detail = `got ${got}`;
    } catch (err) {
      detail = `request failed: ${err.message}`;
    }
    if (ok) earned += test.weight;
    console.log(
      `${ok ? 'PASS' : 'FAIL'} [${test.weight}] ${test.name}${detail ? ` (${detail})` : ''}`,
    );
    rows.push(
      `<li>${ok ? '✅' : '❌'} ${escapeHtml(test.name)} <small>(${test.weight} pt${test.weight === 1 ? '' : 's'})</small>${detail ? ` <em>${escapeHtml(detail)}</em>` : ''}</li>`,
    );
  }
  await server.stop();

  writeResult(
    earned,
    possible,
    `<p>Earned ${earned} of ${possible} test points.</p><ul>${rows.join('')}</ul>`,
  );
  console.log(`Done: ${earned}/${possible}`);
}

main();
