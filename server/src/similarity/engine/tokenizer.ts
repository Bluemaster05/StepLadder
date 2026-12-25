import type { TextKind } from './extractContent';

/** A file as comparable tokens: a hash of each one, and the line it is on (from 1). */
export interface TokenStream {
  hashes: Uint32Array;
  lines: Uint32Array;
}

class TokenWriter {
  private hashes = new Uint32Array(1024);
  private lines = new Uint32Array(1024);
  private length = 0;

  push(hash: number, line: number) {
    if (this.length === this.hashes.length) {
      const hashes = new Uint32Array(this.length * 2);
      const lines = new Uint32Array(this.length * 2);
      hashes.set(this.hashes);
      lines.set(this.lines);
      this.hashes = hashes;
      this.lines = lines;
    }
    this.hashes[this.length] = hash;
    this.lines[this.length++] = line;
  }

  done(): TokenStream {
    return {
      hashes: this.hashes.slice(0, this.length),
      lines: this.lines.slice(0, this.length),
    };
  }
}

function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

const words = (list: string) => new Set(list.split(' '));

const hashed = (list: string) =>
  new Map([...words(list)].map((word) => [word, hashText(word)]));

// Words that give a program its shape, across the languages courses use. Every other name is
// the same token, so renaming things doesn't hide a copy. For the same reason, words that are
// also everyday variable names ("end", "type", "order") are left out: missing one costs little
const KEYWORDS = hashed(
  'abstract and as assert async await begin bool boolean break byte case catch char class const constexpr continue def default defer del delete do double elif else elsif enum except export extends extern false final finally float fn for foreach from func function goto if implements import in instanceof int interface is lambda let long mut namespace new nil none nonlocal not null or pass private protected pub public raise readonly rescue return self short signed sizeof static struct super switch synchronized this throw throws true try typedef typeof undefined unless unsafe unsigned until using var virtual void volatile while with yield',
);
const SQL_KEYWORDS = hashed(
  'select from where join inner left right full outer cross on group by order having limit offset insert into values update set delete create alter drop table view index primary key foreign references constraint unique check default not null and or in exists between like is case when then else end as distinct union all with asc desc count sum avg min max',
);
const MAX_KEYWORD_LENGTH = 12;
const NAME = hashText('<name>');
const NUMBER = hashText('<number>');
const STRING = hashText('<string>');

const HASH_COMMENTS = words(
  'py pyw pyi rb sh bash zsh ps1 pl pm r jl yml yaml toml mk makefile dockerfile cmake tf ex exs nim coffee env conf cfg ini',
);
const DASH_COMMENTS = words('sql lua hs elm ada adb ads vhd vhdl');
const SEMICOLON_COMMENTS = words('asm s lisp cl clj scm rkt el ini');
// Where a single quote is an apostrophe or a lifetime as often as it opens a string
const NO_SINGLE_QUOTES = words(
  'rs hs ml lisp cl clj scm rkt el html htm xml vue svelte',
);

/** What tells a file's language: its extension, or its name when it has none. */
function languageOf(filePath: string): string {
  const base = filePath.slice(filePath.lastIndexOf('/') + 1).toLowerCase();
  return base.slice(base.lastIndexOf('.') + 1);
}

const isDigit = (c: number) => c >= 48 && c <= 57;
const isNameStart = (c: number) =>
  (c >= 97 && c <= 122) ||
  (c >= 65 && c <= 90) ||
  c === 95 ||
  c === 36 ||
  c > 127;
const isNamePart = (c: number) => isNameStart(c) || isDigit(c);

/**
 * Turns source code in any language into tokens without parsing it: comments and spacing are
 * dropped, names, numbers and strings each become one kind of token, and keywords and
 * punctuation stay.
 */
export function tokenizeCode(text: string, filePath: string): TokenStream {
  const out = new TokenWriter();
  const language = languageOf(filePath);
  const hashComments = HASH_COMMENTS.has(language);
  const dashComments = DASH_COMMENTS.has(language);
  const semicolonComments = SEMICOLON_COMMENTS.has(language);
  const singleQuotes = !NO_SINGLE_QUOTES.has(language);
  const tripleQuotes = language.startsWith('py');
  const keywords = language === 'sql' ? SQL_KEYWORDS : KEYWORDS;
  const length = text.length;
  let line = 1;
  let i = 0;

  const skipLine = () => {
    const end = text.indexOf('\n', i);
    i = end === -1 ? length : end;
  };
  /** Moves past `close`, counting lines. */
  const skipPast = (close: string, from: number) => {
    const found = text.indexOf(close, from);
    const end = found === -1 ? length : found + close.length;
    let newline = text.indexOf('\n', i);
    while (newline !== -1 && newline < end) {
      line++;
      newline = text.indexOf('\n', newline + 1);
    }
    i = end;
  };

  while (i < length) {
    const c = text.charCodeAt(i);
    if (c === 10) {
      line++;
      i++;
      continue;
    }
    if (c <= 32 || c === 0xa0 || c === 0xfeff) {
      i++;
      continue;
    }
    const next = i + 1 < length ? text.charCodeAt(i + 1) : 0;

    if (
      (c === 47 && next === 47) || // //
      (c === 35 && hashComments) || // #
      (c === 45 && next === 45 && dashComments) || // --
      (c === 59 && semicolonComments) // ;
    ) {
      skipLine();
      continue;
    }
    if (c === 47 && next === 42) {
      skipPast('*/', i + 2);
      continue;
    }
    if (c === 60 && text.startsWith('<!--', i)) {
      skipPast('-->', i + 4);
      continue;
    }

    if (isNameStart(c)) {
      const start = i++;
      while (i < length && isNamePart(text.charCodeAt(i))) i++;
      // SQL and older languages are written in either case
      const keyword =
        i - start <= MAX_KEYWORD_LENGTH
          ? keywords.get(text.slice(start, i).toLowerCase())
          : undefined;
      out.push(keyword ?? NAME, line);
      continue;
    }
    if (isDigit(c)) {
      i++;
      while (i < length) {
        const d = text.charCodeAt(i);
        const isDecimalPoint = d === 46 && isDigit(text.charCodeAt(i + 1));
        if (!isNamePart(d) && !isDecimalPoint) break;
        i++;
      }
      out.push(NUMBER, line);
      continue;
    }
    if (c === 34 || c === 96 || (c === 39 && singleQuotes)) {
      const triple = text[i].repeat(3);
      if (tripleQuotes && text.startsWith(triple, i)) {
        // Python's docstrings are comments
        skipPast(triple, i + 3);
        continue;
      }
      const startLine = line;
      i++;
      while (i < length) {
        const s = text.charCodeAt(i);
        if (s === 92) {
          if (text.charCodeAt(i + 1) === 10) line++;
          i += 2;
          continue;
        }
        if (s === 10) {
          // An unclosed quote ends with its line, so it can't swallow the file
          if (c !== 96) break;
          line++;
        }
        i++;
        if (s === c) break;
      }
      out.push(STRING, startLine);
      continue;
    }
    out.push(c, line);
    i++;
  }
  return out.done();
}

// Languages written without spaces are compared a character at a time
const TEXT_TOKENS =
  /\n|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]|[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

/** Turns prose into its words, ignoring case, punctuation and spacing. */
export function tokenizeText(text: string): TokenStream {
  const out = new TokenWriter();
  let line = 1;
  for (const [word] of text.toLowerCase().matchAll(TEXT_TOKENS)) {
    if (word === '\n') line++;
    else out.push(hashText(word.replaceAll('’', "'")), line);
  }
  return out.done();
}

export function tokenize(file: {
  text: string;
  path: string;
  kind: TextKind;
}): TokenStream {
  return file.kind === 'CODE'
    ? tokenizeCode(file.text, file.path)
    : tokenizeText(file.text);
}
