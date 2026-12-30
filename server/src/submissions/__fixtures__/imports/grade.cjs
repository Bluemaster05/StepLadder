const { readFileSync, writeFileSync } = require('node:fs');
const { isDeepStrictEqual } = require('node:util');
const { Failed, submission } = require('@stepladder/submission');

(async () => {
  function fails(action) {
    try {
      action();
      return false;
    } catch {
      return true;
    }
  }

  const crash = submission.call('solution.py', 'crash');
  const program = submission.run('python3 solution.py', { input: '2 5\n' });
  const slow = submission.run(['sleep', '30'], { timeout: 0.5 });
  writeFileSync('words.txt', 'put here\n');
  submission.put('words.txt', 'words.txt');
  const server = submission.start('python3 server.py');
  const first = [];
  for await (const line of server.stdout) {
    first.push(line);
    if (first.length === 2) break;
  }
  const checks = {
    call: submission.call('solution.py', 'power', 2, 5) === 32,
    text:
      submission.call('solution.py', 'greet', 'Zoë "Z"\n') === 'Hi, Zoë "Z"\n',
    list: isDeepStrictEqual(
      submission.call('solution.py', 'evens', [1, 2, 3, 4]),
      [2, 4],
    ),
    thrown:
      submission.thrown(submission.call('solution.py', 'fail')) ===
      'ValueError',
    failure:
      crash instanceof Failed &&
      ['signaled', 'loadError'].includes(crash.status),
    run:
      program.stdout === '32\n' &&
      program.exitCode === 0 &&
      program.status === 'exited',
    timeout:
      slow.timedOut &&
      slow.exitCode === null &&
      slow.duration > 0.4 &&
      slow.duration < 5,
    put: submission.run('cat words.txt').stdout === 'put here\n',
    uploaded: fails(() => submission.get('solution.py', 'copy.py')),
    server:
      first[0] === 'listening' &&
      first[1]?.startsWith('still') &&
      server.running &&
      (await server.stop()).status === 'stopped',
    get:
      !fails(() => submission.get('made.txt', 'made.txt')) &&
      readFileSync('made.txt', 'utf8') === '32\n',
  };
  // Left running: it mustn't keep Node.js open
  submission.start('sleep 60');
  console.log(JSON.stringify(checks));
})();
