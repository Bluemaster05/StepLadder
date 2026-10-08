const items = [];
let nextId = 1;

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'));
      } catch {
        resolve(null);
      }
    });
  });
}

async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const match = url.pathname.match(/^\/items\/(\d+)$/);

  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, { status: 'ok' });
  }
  if (req.method === 'GET' && url.pathname === '/items') {
    return send(res, 200, items);
  }
  if (req.method === 'POST' && url.pathname === '/items') {
    const body = await readBody(req);
    if (!body || typeof body.name !== 'string') {
      return send(res, 400, { error: 'name is required' });
    }
    const item = { id: nextId++, name: body.name };
    items.push(item);
    return send(res, 201, item);
  }
  if (req.method === 'GET' && match) {
    const item = items.find((i) => i.id === Number(match[1]));
    return item ? send(res, 200, item) : send(res, 404, { error: 'not found' });
  }
  send(res, 404, { error: 'not found' });
}

module.exports = { handler };
