// Plain-text answer grader: "Which HTTP status code means the resource was not found?"
// Full points for 404 (extra words are fine), nothing otherwise.
const fs = require('fs');
const path = require('path');

const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const answer = fs.readFileSync(input.paths.textAnswer, 'utf8').trim();
const correct = /\b404\b/.test(answer);

console.log(`Answer: ${JSON.stringify(answer)} -> ${correct ? 'correct' : 'incorrect'}`);

fs.mkdirSync(path.dirname(input.paths.output), { recursive: true });
fs.writeFileSync(
  input.paths.output,
  JSON.stringify(
    {
      score: correct ? input.points : 0,
      feedbackHtml: correct
        ? '<p>Correct: <strong>404 Not Found</strong>.</p>'
        : '<p>Not quite. Look up the 4xx status codes: which one says the server has nothing at that URL?</p>',
      breakdown: { earned: correct ? 1 : 0, possible: 1 },
    },
    null,
    2,
  ),
);
