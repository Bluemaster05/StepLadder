// Only the read endpoints so far
const items = [];

function handler(req, res) {
  res.setHeader('content-type', 'application/json');
  if (req.method === 'GET' && req.url === '/health') {
    res.statusCode = 200;
    return res.end(JSON.stringify({ status: 'ok' }));
  }
  if (req.method === 'GET' && req.url === '/items') {
    res.statusCode = 200;
    return res.end(JSON.stringify(items));
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'not found' }));
}

module.exports = { handler };
