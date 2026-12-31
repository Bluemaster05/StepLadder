// Correct (expected 2 of 2 checks)
const http = require('http');

http
  .createServer((req, res) => {
    res.statusCode = req.url === '/health' ? 200 : 404;
    res.end(req.url === '/health' ? 'OK' : 'Not found');
  })
  .listen(3000, () => console.log('Listening on port 3000'));
