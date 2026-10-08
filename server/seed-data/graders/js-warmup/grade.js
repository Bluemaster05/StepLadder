// JavaScript warm-up grader: five functions in student/index.js, one test each.
const fs = require('fs');
const path = require('path');

const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const studentFile = path.join(input.paths.student, 'index.js');

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function writeResult(earned, possible, feedbackHtml) {
  fs.mkdirSync(path.dirname(input.paths.output), { recursive: true });
  fs.writeFileSync(
    input.paths.output,
    JSON.stringify(
      {
        score: Math.round((input.points * earned) / possible),
        feedbackHtml,
        breakdown: { earned, possible },
      },
      null,
      2,
    ),
  );
}

const tests = [
  {
    name: 'add(2, 3) returns 5',
    check: (m) => [m.add(2, 3) === 5, m.add(2, 3)],
  },
  {
    name: "reverseString('hello') returns 'olleh'",
    check: (m) => [m.reverseString('hello') === 'olleh', m.reverseString('hello')],
  },
  {
    name: "isPalindrome('Racecar') is true and isPalindrome('hello') is false",
    check: (m) => [
      m.isPalindrome('Racecar') === true && m.isPalindrome('hello') === false,
      [m.isPalindrome('Racecar'), m.isPalindrome('hello')],
    ],
  },
  {
    name: 'fizzBuzz(15) returns the 15 FizzBuzz strings',
    check: (m) => {
      const expected = [
        '1', '2', 'Fizz', '4', 'Buzz', 'Fizz', '7', '8', 'Fizz', 'Buzz',
        '11', 'Fizz', '13', '14', 'FizzBuzz',
      ];
      const actual = m.fizzBuzz(15);
      return [same(actual, expected), actual];
    },
  },
  {
    name: "countVowels('Web Services') returns 4",
    check: (m) => [m.countVowels('Web Services') === 4, m.countVowels('Web Services')],
  },
];

if (!fs.existsSync(studentFile)) {
  const found = fs.readdirSync(input.paths.student).join(', ') || 'nothing';
  console.log('index.js is missing');
  writeResult(
    0,
    tests.length,
    `<p><strong>index.js was not found.</strong> Your zip should contain index.js at the top level.</p><p>Files found: ${escapeHtml(found)}</p>`,
  );
  process.exit(0);
}

let student;
try {
  student = require(studentFile);
} catch (err) {
  console.log(`Could not load index.js: ${err.name}`);
  writeResult(
    0,
    tests.length,
    `<p><strong>Your index.js could not be loaded.</strong></p><pre>${escapeHtml(`${err.name}: ${err.message}`)}</pre>`,
  );
  process.exit(0);
}

let passed = 0;
const rows = tests.map((test) => {
  let ok = false;
  let detail = '';
  try {
    const [result, actual] = test.check(student);
    ok = result;
    if (!ok) detail = `got ${JSON.stringify(actual)}`;
  } catch (err) {
    detail = `threw ${err.name}: ${err.message}`;
  }
  if (ok) passed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${test.name}${detail ? ` (${detail})` : ''}`);
  return `<li>${ok ? '✅' : '❌'} ${escapeHtml(test.name)}${detail ? ` <em>${escapeHtml(detail)}</em>` : ''}</li>`;
});

writeResult(
  passed,
  tests.length,
  `<p>Passed ${passed} of ${tests.length} tests.</p><ul>${rows.join('')}</ul>`,
);
console.log(`Done: ${passed}/${tests.length}`);
