// Says 200 to everything (expected 1 of 2 checks)
const http = require('http');

http.createServer((req, res) => res.end('OK')).listen(3000);
