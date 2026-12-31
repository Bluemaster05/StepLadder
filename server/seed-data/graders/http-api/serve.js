// Serves the student's app.js. The grader puts this file in the submission and starts it there,
// so it can't be trusted: the grader only believes the answers to its own requests.
const http = require('http');

let handler;
try {
  handler = require('./app.js').handler;
} catch (err) {
  console.log(`error ${err.message.split('\n')[0]}`);
  process.exit(1);
}
if (typeof handler !== 'function') {
  console.log('no handler');
  process.exit(1);
}
http
  .createServer(handler)
  .listen(Number(process.argv[2]), '127.0.0.1', () => console.log('listening'));
