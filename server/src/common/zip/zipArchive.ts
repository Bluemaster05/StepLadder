import { UnprocessableEntityException } from '@nestjs/common';
import { createWriteStream, promises as fs } from 'fs';
import { pipeline } from 'stream/promises';
import { promisify } from 'util';
import { crc32, deflateRaw } from 'zlib';
import {
  getFileNameLowLevel,
  openPromise,
  type Entry,
  type ZipFile,
} from 'yauzl';
import { looksBinary, MAX_VIEWED_BYTES } from '../functions/viewedFile';

/**
 * Looks inside uploaded zips without unpacking them. The zips are untrusted, so nothing
 * from one is ever written to disk under a name it chose, only one file is decompressed at
 * a time, and that stops at MAX_VIEWED_BYTES however much more a zip bomb would produce.
 */

/** Entries listed from one zip. */
export const MAX_ZIP_ENTRIES = 20_000;
/** Names, extra fields and comments read from one zip's file list. */
const MAX_ZIP_LIST_BYTES = 8 * 1024 * 1024;
/** Longer or deeper paths are left out: they would freeze a browser's file tree. */
export const MAX_ZIP_PATH_LENGTH = 1024;
const MAX_ZIP_PATH_DEPTH = 64;

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const MAX_UINT32 = 0xffffffff;
const MAX_UINT16 = 0xffff;

const FLAG_SIZES_AFTER_DATA = 0x8;
const FLAG_UTF8 = 0x800;
const EXTRA_ZIP64 = 0x0001;
const EXTRA_TIMESTAMP = 0x5455;

const DAMAGED = 'This file is corrupted or not a valid zip file.';
const UNREADABLE =
  'This file is corrupted or uses an unsupported compression method.';
const PASSWORD_PROTECTED = 'This file is password protected.';
const NOT_EDITABLE =
  'This zip file cannot be edited in the browser. Edit it locally and re-upload it.';

export interface ZipTreeEntry {
  path: string;
  type: 'file' | 'dir';
  size: number;
}

export interface ZipTree {
  entries: ZipTreeEntry[];
  /** The zip has entries that aren't listed. */
  incomplete: boolean;
}

export interface ZipFileContent {
  path: string;
  size: number;
  /** Only the first MAX_VIEWED_BYTES are returned. */
  truncated: boolean;
  binary: boolean;
  /** The content is the whole file, and saving it as UTF-8 gives the same bytes back. */
  editable: boolean;
  content: string | null;
}

interface ZipListing {
  raw: Entry[];
  byPath: Map<string, { listed: ZipTreeEntry; entry: Entry }>;
  incomplete: boolean;
}

/**
 * Where an entry ends up when the grading container unpacks the zip: Python's zipfile cuts
 * names at a NUL and drops empty, "." and ".." parts.
 */
export function zipEntryPath(name: string): string {
  return name
    .split('\0')[0]
    .split('/')
    .filter((part) => part !== '' && part !== '.' && part !== '..')
    .join('/');
}

async function withZip<T>(
  file: string,
  work: (zip: ZipFile) => Promise<T>,
): Promise<T> {
  let zip: ZipFile;
  try {
    // Names are decoded here instead: yauzl refuses a whole zip over one odd name
    zip = await openPromise(file, { decodeStrings: false, autoClose: false });
  } catch {
    throw new UnprocessableEntityException(DAMAGED);
  }
  // Without a listener, a late error would take the process down
  zip.on('error', () => undefined);
  try {
    return await work(zip);
  } finally {
    zip.close();
  }
}

/**
 * Whether the file list goes on past the number of entries the zip says it has. Unpacking
 * ignores that number, so a miscounted zip could hold files that yauzl never reports.
 */
async function hasUncountedEntries(
  file: string,
  zip: ZipFile,
): Promise<boolean> {
  const handle = await fs.open(file, 'r');
  try {
    const signature = Buffer.alloc(4);
    // The cursor is a number; its type declaration is wrong
    await handle.read(signature, 0, 4, Number(zip.readEntryCursor));
    return signature.readUInt32LE(0) === CENTRAL_HEADER;
  } finally {
    await handle.close();
  }
}

async function listEntries(file: string, zip: ZipFile): Promise<ZipListing> {
  const raw: Entry[] = [];
  const byPath: ZipListing['byPath'] = new Map();
  let incomplete = false;
  let listBytes = 0;
  try {
    for await (const entry of zip.eachEntry()) {
      listBytes +=
        entry.fileNameLength + entry.extraFieldLength + entry.fileCommentLength;
      if (raw.length >= MAX_ZIP_ENTRIES || listBytes > MAX_ZIP_LIST_BYTES) {
        incomplete = true;
        break;
      }
      raw.push(entry);
      const name = getFileNameLowLevel(
        entry.generalPurposeBitFlag,
        entry.fileNameRaw,
        entry.extraFields,
        true,
      ).split('\0')[0];
      const path = zipEntryPath(name);
      if (path === '') continue;
      if (
        path.length > MAX_ZIP_PATH_LENGTH ||
        path.split('/').length > MAX_ZIP_PATH_DEPTH
      ) {
        incomplete = true;
        continue;
      }
      const type = name.endsWith('/') ? 'dir' : 'file';
      // Of two entries with the same path, unpacking keeps the last
      byPath.set(path, {
        listed: {
          path,
          type,
          size: type === 'file' ? entry.uncompressedSize : 0,
        },
        entry,
      });
    }
    incomplete ||= await hasUncountedEntries(file, zip);
  } catch {
    throw new UnprocessableEntityException(DAMAGED);
  }
  return { raw, byPath, incomplete };
}

/** Every file and folder in a zip. */
export async function readZipTree(file: string): Promise<ZipTree> {
  return withZip(file, async (zip) => {
    const { byPath, incomplete } = await listEntries(file, zip);
    const entries = [...byPath.values()].map(({ listed }) => listed);
    entries.sort((a, b) => a.path.localeCompare(b.path));
    return { entries, incomplete };
  });
}

/** Up to `limit` bytes of an entry, and whether there was more. */
async function readEntry(
  zip: ZipFile,
  entry: Entry,
  limit: number,
): Promise<{ content: Buffer; truncated: boolean }> {
  if (entry.isEncrypted()) {
    throw new UnprocessableEntityException(PASSWORD_PROTECTED);
  }
  const chunks: Buffer[] = [];
  let read = 0;
  try {
    const stream: AsyncIterable<Buffer> =
      await zip.openReadStreamPromise(entry);
    for await (const chunk of stream) {
      chunks.push(chunk);
      read += chunk.length;
      // Leaving the loop closes the stream, so the rest is never decompressed
      if (read > limit) break;
    }
  } catch {
    throw new UnprocessableEntityException(UNREADABLE);
  }
  return {
    content: Buffer.concat(chunks).subarray(0, limit),
    truncated: read > limit,
  };
}

/** One file from a zip, or null when it has no such file. */
export async function readZipFile(
  file: string,
  wanted: string,
): Promise<ZipFileContent | null> {
  return withZip(file, async (zip) => {
    const { byPath } = await listEntries(file, zip);
    const found = byPath.get(zipEntryPath(wanted));
    if (!found || found.listed.type !== 'file') return null;
    const { content, truncated } = await readEntry(
      zip,
      found.entry,
      MAX_VIEWED_BYTES,
    );
    const binary = looksBinary(content);
    const text = binary ? null : content.toString('utf8');
    return {
      path: found.listed.path,
      size: found.listed.size,
      truncated,
      binary,
      editable:
        text !== null &&
        !truncated &&
        Buffer.from(text, 'utf8').equals(content),
      content: text,
    };
  });
}

export interface ZipFilesRequest {
  /** Files to look at; the rest are left out as if the zip didn't have them. */
  include: (path: string) => boolean;
  /** Which of those to read the contents of. */
  read: (path: string) => boolean;
  maxFiles: number;
  /** A longer file isn't read at all. */
  maxFileBytes: number;
  maxTotalBytes: number;
}

export interface ZipFiles {
  /** Every included file, read or not, by path. */
  entries: { path: string; crc32: number; size: number }[];
  files: { path: string; content: Buffer }[];
  /** Files were left out: over a limit, damaged, or password protected. */
  incomplete: boolean;
}

/** Reads many files from a zip, one at a time and never more than the limits in all. */
export async function readZipFiles(
  file: string,
  { include, read, maxFiles, maxFileBytes, maxTotalBytes }: ZipFilesRequest,
): Promise<ZipFiles> {
  return withZip(file, async (zip) => {
    const listing = await listEntries(file, zip);
    const wanted = [...listing.byPath.values()]
      .filter(({ listed }) => listed.type === 'file' && include(listed.path))
      .sort((a, b) => (a.listed.path < b.listed.path ? -1 : 1));

    const files: ZipFiles['files'] = [];
    let { incomplete } = listing;
    let total = 0;
    for (const { listed, entry } of wanted) {
      if (!read(listed.path) || listed.size === 0) continue;
      const room = Math.min(maxFileBytes, maxTotalBytes - total);
      if (files.length >= maxFiles || listed.size > room) {
        incomplete = true;
        continue;
      }
      try {
        // The listed size can lie, so what comes out is limited too
        const { content, truncated } = await readEntry(zip, entry, room);
        if (truncated) {
          incomplete = true;
          continue;
        }
        total += content.length;
        files.push({ path: listed.path, content });
      } catch {
        incomplete = true;
      }
    }
    return {
      entries: wanted.map(({ listed, entry }) => ({
        path: listed.path,
        crc32: entry.crc32,
        size: listed.size,
      })),
      files,
      incomplete,
    };
  });
}

interface EntryHeader {
  versionNeededToExtract: number;
  flags: number;
  compressionMethod: number;
  lastModFileTime: number;
  lastModFileDate: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  name: Buffer;
}

/** The fields local and central headers share, from "version needed" to the name length. */
function sharedHeader(entry: EntryHeader): Buffer {
  const header = Buffer.alloc(24);
  header.writeUInt16LE(entry.versionNeededToExtract, 0);
  header.writeUInt16LE(entry.flags, 2);
  header.writeUInt16LE(entry.compressionMethod, 4);
  header.writeUInt16LE(entry.lastModFileTime, 6);
  header.writeUInt16LE(entry.lastModFileDate, 8);
  header.writeUInt32LE(entry.crc32, 10);
  header.writeUInt32LE(entry.compressedSize, 14);
  header.writeUInt32LE(entry.uncompressedSize, 18);
  header.writeUInt16LE(entry.name.length, 22);
  return header;
}

function extraWithout(entry: Entry, ids: number[]): Buffer {
  return Buffer.concat(
    entry.extraFields
      .filter(({ id }) => !ids.includes(id))
      .flatMap(({ id, data }) => {
        const head = Buffer.alloc(4);
        head.writeUInt16LE(id, 0);
        head.writeUInt16LE(data.length, 2);
        return [head, data];
      }),
  );
}

/** A time as zips store it: local, in two-second steps. */
function dosTime(when: Date): { time: number; date: number } {
  return {
    time:
      (when.getHours() << 11) |
      (when.getMinutes() << 5) |
      (when.getSeconds() >> 1),
    date:
      ((when.getFullYear() - 1980) << 9) |
      ((when.getMonth() + 1) << 5) |
      when.getDate(),
  };
}

/** The zip's bytes with `target` holding `content`. Other entries' data is copied as it is. */
async function* rewrittenZip(
  zip: ZipFile,
  entries: Entry[],
  target: Entry,
  content: Buffer,
): AsyncGenerator<Buffer> {
  const deflated = await promisify(deflateRaw)(content);
  const now = dosTime(new Date());
  const list: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const isTarget = entry === target;
    const header: EntryHeader = isTarget
      ? {
          versionNeededToExtract: 20,
          flags: entry.generalPurposeBitFlag & FLAG_UTF8,
          compressionMethod: 8,
          lastModFileTime: now.time,
          lastModFileDate: now.date,
          crc32: crc32(content),
          compressedSize: deflated.length,
          uncompressedSize: content.length,
          name: entry.fileNameRaw,
        }
      : {
          versionNeededToExtract: entry.versionNeededToExtract,
          // The sizes are known by now, so they go in the header instead of after the data
          flags: entry.generalPurposeBitFlag & ~FLAG_SIZES_AFTER_DATA,
          compressionMethod: entry.compressionMethod,
          lastModFileTime: entry.lastModFileTime,
          lastModFileDate: entry.lastModFileDate,
          crc32: entry.crc32,
          compressedSize: entry.compressedSize,
          uncompressedSize: entry.uncompressedSize,
          name: entry.fileNameRaw,
        };
    const shared = sharedHeader(header);

    const signature = Buffer.alloc(4);
    signature.writeUInt32LE(LOCAL_HEADER, 0);
    // The two zero bytes say there is no extra field here; the file list below has it
    yield Buffer.concat([signature, shared, Buffer.alloc(2), header.name]);
    if (isTarget) {
      yield deflated;
    } else {
      const data: AsyncIterable<Buffer> = await zip.openReadStreamPromise(
        entry,
        { decodeFileData: false },
      );
      yield* data;
    }

    const extra = extraWithout(
      entry,
      isTarget ? [EXTRA_ZIP64, EXTRA_TIMESTAMP] : [EXTRA_ZIP64],
    );
    const start = Buffer.alloc(6);
    start.writeUInt32LE(CENTRAL_HEADER, 0);
    start.writeUInt16LE(entry.versionMadeBy, 4);
    const rest = Buffer.alloc(16);
    rest.writeUInt16LE(extra.length, 0);
    rest.writeUInt16LE(entry.fileCommentRaw.length, 2);
    // 4: disk number, always 0
    rest.writeUInt16LE(entry.internalFileAttributes, 6);
    rest.writeUInt32LE(entry.externalFileAttributes, 8);
    rest.writeUInt32LE(offset, 12);
    list.push(start, shared, rest, header.name, extra, entry.fileCommentRaw);
    offset += 30 + header.name.length + header.compressedSize;
  }

  const listed = Buffer.concat(list);
  yield listed;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END_OF_CENTRAL_DIRECTORY, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(listed.length, 12);
  end.writeUInt32LE(offset, 16);
  yield end;
}

/**
 * Writes a copy of a zip to `destination` with one existing file's contents replaced. Every
 * other file keeps its data, permissions and dates. Returns false, writing nothing, when
 * the zip has no such file.
 */
export async function replaceZipFile(
  source: string,
  destination: string,
  wanted: string,
  content: Buffer,
): Promise<boolean> {
  const { size: sourceSize } = await fs.stat(source);
  return withZip(source, async (zip) => {
    const { raw, byPath, incomplete } = await listEntries(source, zip);
    const target = byPath.get(zipEntryPath(wanted));
    if (!target || target.listed.type !== 'file') return false;

    // More data than the zip's own size means entries share it, and each would get a copy
    const dataBytes = raw.reduce((sum, entry) => sum + entry.compressedSize, 0);
    if (
      incomplete ||
      raw.length > MAX_UINT16 ||
      dataBytes > sourceSize ||
      sourceSize + content.length >= MAX_UINT32 ||
      raw.some((e) => e.isEncrypted() || e.uncompressedSize >= MAX_UINT32)
    ) {
      throw new UnprocessableEntityException(NOT_EDITABLE);
    }
    await pipeline(
      rewrittenZip(zip, raw, target.entry, content),
      createWriteStream(destination),
    );
    return true;
  });
}
