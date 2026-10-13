const items = [];

// Waits for the "database" to be ready... which never happens
let ready = false;
while (!ready) {
  // spin
}

function handler(req, res) {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(items));
}

module.exports = { handler };
