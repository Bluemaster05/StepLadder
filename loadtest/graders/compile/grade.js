// Compiles the student's C file with a generated library, like a class project with many
// source files, then checks its output. Nearly all of its time is gcc.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const build = '/tmp/build';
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
fs.copyFileSync(path.join(input.paths.student, 'main.c'), path.join(build, 'main.c'));
fs.writeFileSync(
  path.join(build, 'Makefile'),
  'SRC=$(wildcard *.c)\napp: $(SRC:.c=.o)\n\tgcc -o $@ $^\n%.o: %.c\n\tgcc -O2 -c $<\n',
);
execFileSync('make', ['-s', '-j2'], { cwd: build, stdio: 'inherit' });
const passed = execFileSync(path.join(build, 'app'), { encoding: 'utf8' }).trim() === '42';

fs.mkdirSync(path.dirname(input.paths.output), { recursive: true });
fs.writeFileSync(
  input.paths.output,
  JSON.stringify({ score: passed ? input.points : 0, feedbackHtml: `<p>${passed ? 'Passed' : 'Failed'}</p>` }),
);
