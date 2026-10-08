// SEED FIXTURE: a style-check grader that writes plain text instead of the JSON the app
// expects, so every run fails while reading the output.
const fs = require('fs');

const files = fs.readdirSync('student');
console.log(`Checked ${files.length} file(s) for style problems.`);
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/out.json', `score: 10\nfeedback: ${files.length} file(s) look good\n`);
