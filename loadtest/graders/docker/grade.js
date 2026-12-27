// Starts Postgres in the run's own Docker daemon, loads the student's schema and checks a query.
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const docker = (args, options = {}) => execFileSync('docker', args, { encoding: 'utf8', ...options });

docker(['run', '-d', '--name', 'db', '-e', 'POSTGRES_PASSWORD=test', 'postgres:17-alpine']);
const deadline = Date.now() + 90_000;
// Over TCP: during first-time setup it answers on the socket before it's really up
while (spawnSync('docker', ['exec', 'db', 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']).status !== 0) {
  if (Date.now() > deadline) throw new Error('Postgres did not start in 90 seconds');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
}
const psql = ['exec', '-i', 'db', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt'];
docker(psql, { input: fs.readFileSync(path.join(input.paths.student, 'schema.sql'), 'utf8') });
const passed = docker([...psql, '-c', 'select sum(total) from orders']).trim() === '5050';

fs.mkdirSync(path.dirname(input.paths.output), { recursive: true });
fs.writeFileSync(
  input.paths.output,
  JSON.stringify({ score: passed ? input.points : 0, feedbackHtml: `<p>${passed ? 'Passed' : 'Failed'}</p>` }),
);
