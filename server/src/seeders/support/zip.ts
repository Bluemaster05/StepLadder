import { promises as fs } from 'fs';
import path from 'path';
import { crc32, deflateRawSync } from 'zlib';

export interface ZipEntry {
  /** Path inside the zip, with forward slashes. A trailing slash makes a folder. */
  name: string;
  data?: Buffer;
}

// Fixed timestamp (2026-09-01 12:00) so the same files always give the same zip
const DOS_TIME = (12 << 11) | (0 << 5) | 0;
const DOS_DATE = ((2026 - 1980) << 9) | (9 << 5) | 1;
const UTF8_NAMES = 0x0800;

/** Builds a zip in memory. Small seed fixtures only: everything is held in memory. */
export function createZip(entries: ZipEntry[]): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const isDir = entry.name.endsWith('/');
    const name = Buffer.from(entry.name, 'utf8');
    const raw = isDir ? Buffer.alloc(0) : (entry.data ?? Buffer.alloc(0));
    const stored = isDir ? raw : deflateRawSync(raw);
    const method = isDir ? 0 : 8;
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(UTF8_NAMES, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(stored.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, name, stored);

    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    // Made by Unix (3), so the permission bits below are honoured
    header.writeUInt16LE((3 << 8) | 20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(UTF8_NAMES, 8);
    header.writeUInt16LE(method, 10);
    header.writeUInt16LE(DOS_TIME, 12);
    header.writeUInt16LE(DOS_DATE, 14);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(stored.length, 20);
    header.writeUInt32LE(raw.length, 24);
    header.writeUInt16LE(name.length, 28);
    // Unix mode in the high bits, MS-DOS directory flag in the low ones
    const mode = isDir ? 0o40755 : 0o100644;
    header.writeUInt32LE(((mode << 16) | (isDir ? 0x10 : 0)) >>> 0, 38);
    header.writeUInt32LE(offset, 42);
    central.push(header, name);

    offset += local.length + name.length + stored.length;
  }

  const centralSize = central.reduce((sum, b) => sum + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...parts, ...central, end]);
}

/** Every file and folder under `dir`, sorted, as zip entries relative to `dir`. */
export async function directoryEntries(dir: string): Promise<ZipEntry[]> {
  const entries: ZipEntry[] = [];
  async function walk(current: string, prefix: string) {
    const items = (await fs.readdir(current, { withFileTypes: true })).sort(
      (a, b) => a.name.localeCompare(b.name),
    );
    for (const item of items) {
      const full = path.join(current, item.name);
      const name = `${prefix}${item.name}`;
      if (item.isDirectory()) {
        entries.push({ name: `${name}/` });
        await walk(full, `${name}/`);
      } else {
        entries.push({ name, data: await fs.readFile(full) });
      }
    }
  }
  await walk(dir, '');
  return entries;
}

export async function zipDirectory(dir: string): Promise<Buffer> {
  return createZip(await directoryEntries(dir));
}
