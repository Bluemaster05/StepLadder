import { promises as fs } from 'fs';
import { promisify } from 'util';
import { inflateRaw } from 'zlib';
import {
  MAX_FILE_BYTES,
  MAX_FILES,
  MAX_TOTAL_BYTES,
  MAX_ZIP_DIRECTORY_BYTES,
  MAX_ZIP_ENTRIES,
} from './limits';

const inflate = promisify(inflateRaw);

const END_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const END_LENGTH = 22;
const MAX_COMMENT = 0xffff;
const ENCRYPTED = 0x1;
const STORED = 0;
const DEFLATED = 8;

export interface ZipFileEntry {
  name: string;
  /** Checksum and size of the unpacked file, from the zip's directory. */
  crc: number;
  size: number;
  compressedSize: number;
  method: number;
  offset: number;
  encrypted: boolean;
}

export interface ZipContents {
  /** Every file the caller wanted, whether or not it was read. */
  entries: ZipFileEntry[];
  files: { name: string; data: Buffer }[];
  /** Files were left out because of the size limits. */
  isPartial: boolean;
}

async function readAt(
  file: fs.FileHandle,
  position: number,
  length: number,
): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await file.read(buffer, 0, length, position);
  return buffer.subarray(0, bytesRead);
}

/** The zip's directory, or null when the file isn't a zip that can be read. */
async function readDirectory(
  file: fs.FileHandle,
): Promise<{ entries: ZipFileEntry[]; isPartial: boolean } | null> {
  const { size } = await file.stat();
  const tailLength = Math.min(size, END_LENGTH + MAX_COMMENT);
  const tail = await readAt(file, size - tailLength, tailLength);
  let end = tail.length - END_LENGTH;
  while (end >= 0 && tail.readUInt32LE(end) !== END_SIGNATURE) end--;
  if (end < 0) return null;

  const directorySize = tail.readUInt32LE(end + 12);
  const directory = await readAt(
    file,
    tail.readUInt32LE(end + 16),
    Math.min(directorySize, MAX_ZIP_DIRECTORY_BYTES, size),
  );
  const entries: ZipFileEntry[] = [];
  let at = 0;
  let seen = 0;
  while (
    at + 46 <= directory.length &&
    directory.readUInt32LE(at) === CENTRAL_SIGNATURE &&
    seen < MAX_ZIP_ENTRIES
  ) {
    seen++;
    const nameLength = directory.readUInt16LE(at + 28);
    const name = directory
      .toString('utf8', at + 46, at + 46 + nameLength)
      .replaceAll('\\', '/');
    if (!name.endsWith('/')) {
      entries.push({
        name,
        crc: directory.readUInt32LE(at + 16),
        size: directory.readUInt32LE(at + 24),
        compressedSize: directory.readUInt32LE(at + 20),
        method: directory.readUInt16LE(at + 10),
        offset: directory.readUInt32LE(at + 42),
        encrypted: (directory.readUInt16LE(at + 8) & ENCRYPTED) !== 0,
      });
    }
    at +=
      46 +
      nameLength +
      directory.readUInt16LE(at + 30) +
      directory.readUInt16LE(at + 32);
  }
  return { entries, isPartial: at < directorySize };
}

/** One file's bytes, or null when it is damaged or unpacks to more than its limit. */
async function readEntry(
  file: fs.FileHandle,
  entry: ZipFileEntry,
): Promise<Buffer | null> {
  const local = await readAt(file, entry.offset, 30);
  if (local.length < 30 || local.readUInt32LE(0) !== LOCAL_SIGNATURE) {
    return null;
  }
  const start =
    entry.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
  const packed = await readAt(file, start, entry.compressedSize);
  if (entry.method === STORED) return packed;
  try {
    // The sizes in the directory can lie, so the limit is on what really comes out
    return await inflate(packed, { maxOutputLength: MAX_FILE_BYTES });
  } catch {
    return null;
  }
}

/**
 * Reads the text files of a zip on disk. Only the directory and the wanted files are read,
 * and unpacking stops at the limits, so neither a huge upload nor a zip bomb takes more than
 * a few MB. A file that isn't a zip gives nothing.
 */
export async function readZip(
  zipPath: string,
  isWanted: (name: string) => boolean,
  isText: (name: string) => boolean,
): Promise<ZipContents> {
  const file = await fs.open(zipPath, 'r');
  try {
    const directory = await readDirectory(file);
    if (!directory) return { entries: [], files: [], isPartial: false };
    const entries = directory.entries
      .filter((entry) => isWanted(entry.name))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    const files: ZipContents['files'] = [];
    let isPartial = directory.isPartial;
    let total = 0;
    for (const entry of entries) {
      if (!isText(entry.name) || entry.size === 0) continue;
      if (
        entry.encrypted ||
        (entry.method !== STORED && entry.method !== DEFLATED) ||
        entry.size > MAX_FILE_BYTES ||
        entry.compressedSize > MAX_FILE_BYTES ||
        files.length >= MAX_FILES ||
        total + entry.size > MAX_TOTAL_BYTES
      ) {
        isPartial = true;
        continue;
      }
      const data = await readEntry(file, entry);
      if (!data || total + data.length > MAX_TOTAL_BYTES) {
        isPartial = true;
        continue;
      }
      total += data.length;
      files.push({ name: entry.name, data });
    }
    return { entries, files, isPartial };
  } finally {
    await file.close();
  }
}
