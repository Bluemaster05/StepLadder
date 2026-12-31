// Calls functions in a student's JavaScript or TypeScript file. Run in the student's
// container by `submission call`, with the file as its argument and the calls, as JSON, on
// its input.
import { readFileSync, writeSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const MAX_DEPTH = 50;
const results = Number(process.env.STEPLADDER_RESULTS);
delete process.env.STEPLADDER_RESULTS;
const exit = process.exit.bind(process);
const stringify = JSON.stringify;

class Unsupported extends Error {}

/** The value as JSON, or Unsupported. JSON.stringify would turn some values into others. */
function toJson(value, depth = 0) {
  if (depth > MAX_DEPTH) {
    throw new Unsupported(`a value nested more than ${MAX_DEPTH} deep`);
  }
  switch (typeof value) {
    case 'undefined':
      return 'null';
    case 'boolean':
    case 'string':
      return stringify(value);
    case 'bigint':
      return value.toString();
    case 'number':
      if (!Number.isFinite(value)) {
        throw new Unsupported(`${value}, which JSON has no number for`);
      }
      return stringify(value);
    case 'object': {
      if (value === null) return 'null';
      if (Array.isArray(value) || ArrayBuffer.isView(value)) {
        return `[${Array.from(value, (item) => toJson(item, depth + 1)).join(',')}]`;
      }
      const proto = Object.getPrototypeOf(value);
      if (proto === null || Object.getPrototypeOf(proto) === null) {
        const fields = Object.entries(value).map(
          ([key, item]) => `${stringify(key)}:${toJson(item, depth + 1)}`,
        );
        return `{${fields.join(',')}}`;
      }
      throw new Unsupported(
        `an object of class ${proto.constructor?.name ?? 'unknown'}`,
      );
    }
    default:
      throw new Unsupported(`a ${typeof value}`);
  }
}

function report(status, fields = {}, value = undefined) {
  const parts = [`"status":${stringify(status)}`];
  for (const [key, text] of Object.entries(fields)) {
    parts.push(`${stringify(key)}:${stringify(String(text).slice(0, 2000))}`);
  }
  if (value !== undefined) parts.push(`"value":${value}`);
  let data = Buffer.from(`{${parts.join(',')}}\n`);
  while (data.length > 0) data = data.subarray(writeSync(results, data));
}

function failed(status, err) {
  let error = typeof err;
  let message = '';
  try {
    if (err instanceof Error) {
      error = err.constructor.name || err.name;
      message = err.message;
    } else {
      message = String(err);
    }
  } catch {
    // The student's own error class can throw too
  }
  report(status, { error, message });
}

function find(module, name) {
  for (const start of [module, module.default]) {
    let owner;
    let found = start;
    for (const part of name.split('.')) {
      owner = found;
      found = found?.[part];
    }
    if (typeof found === 'function') return found.bind(owner);
  }
  return null;
}

async function call(module, { function: name, args }) {
  const target = find(module, name);
  if (!target) {
    report('notFound', { message: `there is no exported function called ${name}` });
    return;
  }
  let value;
  try {
    value = await target(...args);
  } catch (err) {
    failed('threw', err);
    return;
  }
  let json;
  try {
    json = toJson(value);
  } catch (err) {
    report('unsupportedValue', { message: `${name} returned ${err.message}` });
    return;
  }
  report('returned', {}, json);
}

const calls = JSON.parse(readFileSync(0, 'utf8'));
const file = resolve(process.argv[1]);
process.argv = [process.argv[0], file];
let student;
try {
  student = await import(pathToFileURL(file).href);
} catch (err) {
  for (const _ of calls) {
    if (err?.code === 'ERR_UNKNOWN_FILE_EXTENSION' && /\.[cm]?ts$/.test(file)) {
      report('loadError', { message: 'TypeScript files need the Node.js 24 image' });
    } else {
      failed('loadError', err);
    }
  }
}
if (student) for (const item of calls) await call(student, item);
// Whatever the student's code left running doesn't hold this up
exit(0);
