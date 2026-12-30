import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { getSubmissionsDir } from '../../common/functions/storagePaths';
import { SubmissionTypeEnum } from '../../submission-type/enums/SubmissionType.enum';
import { originalSubmissionFileName } from '../../submissions/submissionFiles';
import { readZipFiles } from '../../common/zip/zipArchive';
import { MAX_FILE_BYTES, MAX_FILES, MAX_TOTAL_BYTES } from './limits';

export type TextKind = 'CODE' | 'TEXT';

export interface ExtractedFile {
  /** Path in the zip, the uploaded file's name, or '' for a written answer. */
  path: string;
  kind: TextKind;
  text: string;
}

export interface ExtractedContent {
  files: ExtractedFile[];
  /** What makes two uploads the same when there is no text to compare. */
  binarySha256: string | null;
  /** Some files were too big, or too many, to compare. */
  isPartial: boolean;
}

const NOTHING: ExtractedContent = {
  files: [],
  binarySha256: null,
  isPartial: false,
};

const words = (list: string) => new Set(list.split(' '));

// Things a student didn't write: installed packages, build output, editor and system files
const IGNORED_FOLDERS = words(
  '__macosx .git .svn .hg .idea .vscode .vs .gradle .next .nuxt .cache .pytest_cache .mypy_cache .ruff_cache .tox .ipynb_checkpoints node_modules bower_components jspm_packages vendor site-packages __pycache__ venv .venv env dist build target out bin obj coverage pods deriveddata',
);
const IGNORED_FILES = words(
  '.ds_store thumbs.db desktop.ini package-lock.json npm-shrinkwrap.json yarn.lock pnpm-lock.yaml bun.lockb composer.lock gemfile.lock poetry.lock pipfile.lock uv.lock cargo.lock go.sum gradlew gradlew.bat mvnw mvnw.cmd .gitignore .gitattributes .editorconfig',
);
const GENERATED = /\.min\.(js|css|mjs)$|\.bundle\.js$|\.(map|lock|log)$/;
// Data and binary formats. Anything else is read, and skipped if it turns out to be binary
const NOT_TEXT = words(
  '.png .jpg .jpeg .gif .webp .bmp .ico .tif .tiff .svg .psd .ai .mp3 .mp4 .wav .ogg .avi .mov .mkv .webm .ttf .otf .woff .woff2 .eot .pdf .doc .docx .xls .xlsx .ppt .pptx .odt .ods .odp .zip .gz .tgz .tar .rar .7z .jar .war .class .o .a .so .dll .dylib .exe .pdb .lib .wasm .pyc .pyo .pyd .db .sqlite .sqlite3 .bin .dat .pkl .npy .npz .h5 .parquet .json .jsonl .csv .tsv .geojson',
);
const PROSE = words('.txt .md .markdown .rst .adoc .tex');

function isStudentFile(name: string): boolean {
  const parts = name.toLowerCase().split('/');
  const base = parts.pop() ?? '';
  return (
    !parts.some((part) => IGNORED_FOLDERS.has(part)) &&
    !IGNORED_FILES.has(base) &&
    !base.startsWith('._') &&
    !GENERATED.test(base)
  );
}

function isTextName(name: string): boolean {
  return !NOT_TEXT.has(path.extname(name).toLowerCase());
}

function kindOf(name: string): TextKind {
  return PROSE.has(path.extname(name).toLowerCase()) ? 'TEXT' : 'CODE';
}

/** The bytes as text, or null when they aren't text. */
function decode(data: Buffer): string | null {
  if (data.length >= 2 && data[0] === 0xff && data[1] === 0xfe) {
    return data.toString('utf16le', 2);
  }
  // Text files don't contain null bytes; nearly every binary format has one early on
  if (data.subarray(0, 8000).includes(0)) return null;
  // Windows editors start files with a byte order mark
  const start =
    data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf ? 3 : 0;
  return data.toString('utf8', start);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** A code tabs block keeps its code in attributes, one entry per tab. */
function codeTabsText(attrs: unknown): string {
  if (!isObject(attrs) || !Array.isArray(attrs.tabs)) return '';
  return attrs.tabs
    .map((tab: unknown) =>
      isObject(tab) && typeof tab.code === 'string' ? `${tab.code}\n` : '',
    )
    .join('');
}

/** The words of a TipTap document, one line per block. */
export function richTextToPlain(content: string): string {
  let doc: unknown;
  try {
    doc = JSON.parse(content);
  } catch {
    // Older answers were saved as plain text or HTML
    // Not [^>]: a long run of "<" would then take minutes
    return content.replace(/<[^<>]*>/g, ' ');
  }
  let text = '';
  // A stack rather than recursion, since a student can send any nesting
  const stack: unknown[] = [doc];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === '\n') {
      if (text !== '' && !text.endsWith('\n')) text += '\n';
      continue;
    }
    if (!isObject(node)) continue;
    if (typeof node.text === 'string') text += node.text;
    if (node.type === 'hardBreak') text += '\n';
    if (node.type === 'codeTabs') text += codeTabsText(node.attrs);
    if (Array.isArray(node.content)) {
      const children: unknown[] = node.content;
      stack.push('\n');
      for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
    }
  }
  return text.trimEnd();
}

const sha256 = (data: Buffer | string) =>
  createHash('sha256').update(data).digest('hex');

async function extractZip(
  zipPath: string,
  onlyFile?: string,
): Promise<ExtractedContent> {
  const { entries, files, incomplete } = await readZipFiles(zipPath, {
    include: isStudentFile,
    read: (name) =>
      isTextName(name) && (onlyFile === undefined || name === onlyFile),
    maxFiles: MAX_FILES,
    maxFileBytes: MAX_FILE_BYTES,
    maxTotalBytes: MAX_TOTAL_BYTES,
  });
  const extracted: ExtractedFile[] = [];
  for (const { path: name, content } of files) {
    const text = decode(content);
    if (text !== null && text.trim() !== '') {
      extracted.push({ path: name, kind: kindOf(name), text });
    }
  }
  // The zip's own bytes hold timestamps, so what's inside is compared instead
  const checksums = entries
    .filter((entry) => entry.size > 0)
    .map((entry) => `${entry.crc32}:${entry.size}`)
    .sort();
  return {
    files: extracted,
    binarySha256: checksums.length > 0 ? sha256(checksums.join('\n')) : null,
    isPartial: incomplete,
  };
}

async function extractUpload(
  filePath: string,
  name: string,
): Promise<ExtractedContent> {
  const data = await fs.readFile(filePath);
  if (data.length === 0) return NOTHING;
  const isText = isTextName(name);
  const text = isText && data.length <= MAX_FILE_BYTES ? decode(data) : null;
  return {
    files:
      text !== null && text.trim() !== ''
        ? [{ path: name, kind: kindOf(name), text }]
        : [],
    binarySha256: sha256(data),
    isPartial: isText && data.length > MAX_FILE_BYTES,
  };
}

/**
 * The parts of a submission that can be compared. `onlyFile` reads just that file of a zip.
 * Throws when the upload is no longer on disk, or is a zip that can't be read.
 */
export async function extractContent(
  type: SubmissionTypeEnum,
  content: string,
  onlyFile?: string,
): Promise<ExtractedContent> {
  switch (type) {
    case SubmissionTypeEnum.PlainText:
    case SubmissionTypeEnum.RichText: {
      const text =
        type === SubmissionTypeEnum.RichText
          ? richTextToPlain(content)
          : content;
      if (text.trim() === '') return NOTHING;
      return {
        files: [
          { path: '', kind: 'TEXT', text: text.slice(0, MAX_FILE_BYTES) },
        ],
        binarySha256: null,
        isPartial: text.length > MAX_FILE_BYTES,
      };
    }
    case SubmissionTypeEnum.FileUpload:
    case SubmissionTypeEnum.File: {
      if (content === '') return NOTHING;
      // Stored names are server-generated; basename keeps a bad value inside the folder
      const filePath = path.join(getSubmissionsDir(), path.basename(content));
      const name = originalSubmissionFileName(content);
      return type === SubmissionTypeEnum.FileUpload ||
        name.toLowerCase().endsWith('.zip')
        ? extractZip(filePath, onlyFile)
        : extractUpload(filePath, name);
    }
    case SubmissionTypeEnum.None:
      return NOTHING;
  }
}
