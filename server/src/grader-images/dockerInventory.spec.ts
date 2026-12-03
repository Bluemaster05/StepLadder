import { describe, expect, it } from 'vitest';
import { parseDf, parseDfImage, realTags } from './dockerInventory';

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
});
