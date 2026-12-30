// Compiles the student's C file with a generated library, like a class project with many
// source files, then checks its output. Nearly all of its time is gcc, which runs in the
// submission's container.
const fs = require('fs');
const path = require('path');
const { submission } = require('@stepladder/submission');

const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const build = '/tmp/library';
const FILES = 16;
const FUNCTIONS = 60;

fs.mkdirSync(build, { recursive: true });
for (let f = 0; f < FILES; f++) {
  let source = '';
  for (let i = 0; i < FUNCTIONS; i++) {
    source += `int lib_${f}_${i}(int n, int *a) {
  int s = ${i};
  for (int x = 0; x < n; x++) for (int y = x; y < n; y++) {
    s += a[(x * y + ${f}) % n] ^ (s << ${(i % 5) + 1});
    if (s % ${i + 3} == 0) s -= x;
  }
  return s;
}
`;
  }
  fs.writeFileSync(path.join(build, `lib${f}.c`), source);
}
fs.writeFileSync(
  path.join(build, 'Makefile'),
  'SRC=$(wildcard *.c)\napp: $(SRC:.c=.o)\n\tgcc -o $@ $^\n%.o: %.c\n\tgcc -O2 -c $<\n',
);
for (const file of fs.readdirSync(build)) submission.put(path.join(build, file), `build/${file}`);
const made = submission.run('cp main.c build/ && make -s -j2 -C build', { timeout: 100 });
const passed = made.exitCode === 0 && submission.run('build/app').stdout.trim() === '42';

fs.mkdirSync(path.dirname(input.paths.output), { recursive: true });
fs.writeFileSync(
  input.paths.output,
  JSON.stringify({ score: passed ? input.points : 0, feedbackHtml: `<p>${passed ? 'Passed' : 'Failed'}</p>` }),
);
