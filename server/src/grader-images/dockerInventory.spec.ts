import { describe, expect, it } from 'vitest';
import {
  demux,
  imageWithDf,
  parseDf,
  parseDfImage,
  parseDfOutput,
  realTags,
} from './dockerInventory';

describe('dockerInventory', () => {
  it('treats <none>:<none> as no tag', () => {
    expect(realTags(['<none>:<none>'])).toEqual([]);
    expect(realTags(['stepladder-setup:abc'])).toEqual([
      'stepladder-setup:abc',
    ]);
  });

  it('reads an image, treating an unknown shared size as 0', () => {
    expect(
      parseDfImage({
        Id: 'sha256:1',
        RepoTags: null,
        Size: 100,
        SharedSize: -1,
        Containers: 2,
        Created: 1700000000,
      }),
    ).toEqual({
      id: 'sha256:1',
      tags: [],
      sizeBytes: 100,
      sharedBytes: 0,
      containers: 2,
      createdAt: new Date(1700000000 * 1000).toISOString(),
    });
    expect(parseDfImage({ RepoTags: [] })).toBeNull();
  });

  it('adds up images, build cache and containers, biggest image first', () => {
    const result = parseDf({
      LayersSize: 500,
      Images: [
        { Id: 'a', RepoTags: ['x:1'], Size: 10, SharedSize: 5, Created: 1 },
        { Id: 'b', RepoTags: ['y:1'], Size: 30, SharedSize: 0, Created: 1 },
      ],
      BuildCache: [
        { Size: 40, InUse: false, Shared: false },
        { Size: 60, InUse: true, Shared: false },
      ],
      Containers: [
        { State: 'running', SizeRw: 1 },
        { State: 'exited', SizeRw: 2 },
      ],
    });
    expect(result.layersBytes).toBe(500);
    expect(result.images.map((i) => i.id)).toEqual(['b', 'a']);
    expect(result.buildCache).toEqual({
      entries: 2,
      bytes: 100,
      reclaimableBytes: 40,
    });
    expect(result.containers).toEqual({ total: 2, stopped: 1, bytes: 3 });
  });

  it('copes with a missing or odd reply', () => {
    expect(parseDf(null).images).toEqual([]);
    expect(parseDf({ Images: 'nope' }).images).toEqual([]);
  });

  it('reads df -kP output', () => {
    const out =
      'Filesystem 1024-blocks Used Available Capacity Mounted on\n' +
      '/dev/sdd 1055762868 80000000 921000000 8% /docker-root\n';
    expect(parseDfOutput(out, '/var/lib/docker')).toEqual({
      path: '/var/lib/docker',
      totalBytes: 1055762868 * 1024,
      freeBytes: 921000000 * 1024,
    });
    expect(parseDfOutput('df: nope', '/x')).toBeNull();
  });

  it('strips the frame headers from a multiplexed log', () => {
    const frame = (text: string) => {
      const body = Buffer.from(text);
      const header = Buffer.alloc(8);
      header[0] = 1;
      header.writeUInt32BE(body.length, 4);
      return Buffer.concat([header, body]);
    };
    expect(demux(Buffer.concat([frame('a b\n'), frame('c')]))).toBe('a b\nc');
  });

  it('picks a platform image to run df in, else an approved base', () => {
    const image = (tags: string[]) => ({
      id: 'x',
      tags,
      sizeBytes: 0,
      sharedBytes: 0,
      containers: 0,
      createdAt: '',
    });
    expect(
      imageWithDf([image(['redis:7']), image(['stepladder-grader-ubuntu:1'])]),
    ).toBe('stepladder-grader-ubuntu:1');
    expect(imageWithDf([image(['node:20-bullseye'])])).toBe('node:20-bullseye');
    expect(imageWithDf([image(['redis:7'])])).toBeNull();
  });
});
