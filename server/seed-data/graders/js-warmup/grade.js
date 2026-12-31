// JavaScript warm-up grader: five functions in the student's index.js, one test each.
const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('util');
const { Failed, submission } = require('@stepladder/submission');

const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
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

// Each test: the calls to make, and what they must return
const tests = [
  { name: 'add(2, 3) returns 5', calls: [['add', [2, 3]]], expected: [5] },
  {
    name: "reverseString('hello') returns 'olleh'",
    calls: [['reverseString', ['hello']]],
    expected: ['olleh'],
  },
  {
    name: "isPalindrome('Racecar') is true and isPalindrome('hello') is false",
    calls: [
      ['isPalindrome', ['Racecar']],
      ['isPalindrome', ['hello']],
    ],
    expected: [true, false],
  },
  {
    name: 'fizzBuzz(15) returns the 15 FizzBuzz strings',
    calls: [['fizzBuzz', [15]]],
    expected: [
      [
        '1',
        '2',
        'Fizz',
        '4',
        'Buzz',
        'Fizz',
        '7',
        '8',
        'Fizz',
        'Buzz',
        '11',
        'Fizz',
        '13',
        '14',
        'FizzBuzz',
      ],
    ],
  },
  {
    name: "countVowels('Web Services') returns 4",
    calls: [['countVowels', ['Web Services']]],
    expected: [4],
  },
];

const found = submission.run('ls -A').stdout.trim().split('\n');
if (!found.includes('index.js')) {
  console.log('index.js is missing');
  writeResult(
    0,
    tests.length,
    `<p><strong>index.js was not found.</strong> Your zip should contain index.js at the top level.</p><p>Files found: ${escapeHtml(found.join(', ') || 'nothing')}</p>`,
  );
  process.exit(0);
}

let passed = 0;
const rows = [];
for (const test of tests) {
  // The student's code runs in a container of its own; what it returns is compared here
  const actual = submission.callMany('index.js', test.calls);
  const failure = actual.find((value) => value instanceof Failed);
  if (failure?.status === 'loadError') {
    console.log(`Could not load index.js: ${failure.error}`);
    writeResult(
      0,
      tests.length,
      `<p><strong>Your index.js could not be loaded.</strong></p><pre>${escapeHtml(`${failure.error}: ${failure.message}`)}</pre>`,
    );
    process.exit(0);
  }
  const ok = isDeepStrictEqual(actual, test.expected);
  let detail = '';
  if (failure)
    detail =
      [failure.error, failure.message].filter(Boolean).join(': ') ||
      failure.status;
  else if (!ok)
    detail = `got ${JSON.stringify(actual.length === 1 ? actual[0] : actual)}`;
  if (ok) passed += 1;
  console.log(
    `${ok ? 'PASS' : 'FAIL'} ${test.name}${detail ? ` (${detail})` : ''}`,
  );
  rows.push(
    `<li>${ok ? '✅' : '❌'} ${escapeHtml(test.name)}${detail ? ` <em>${escapeHtml(detail)}</em>` : ''}</li>`,
  );
}

writeResult(
  passed,
  tests.length,
  `<p>Passed ${passed} of ${tests.length} tests.</p><ul>${rows.join('')}</ul>`,
);
console.log(`Done: ${passed}/${tests.length}`);
