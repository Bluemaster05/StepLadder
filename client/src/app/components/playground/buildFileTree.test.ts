import { describe, expect, it } from 'vitest';
import { buildFileTree, type TreeNode } from './buildFileTree';

const file = (path: string) => ({ path, type: 'file' as const, size: 1 });
const names = (nodes: TreeNode[]) => nodes.map((node) => node.name);

describe('buildFileTree', () => {
  it('lists folders before files at every level, otherwise in the order given', () => {
    const roots = buildFileTree([
      file('a.txt'),
      file('src/index.js'),
      file('src/lib/math.js'),
      file('tests/a.py'),
      file('z.txt'),
    ]);
    expect(names(roots)).toEqual(['src', 'tests', 'a.txt', 'z.txt']);
    expect(names(roots[0].children)).toEqual(['lib', 'index.js']);
  });

  it('counts an empty folder as a folder', () => {
    expect(names(buildFileTree([file('a'), { path: 'empty', type: 'dir', size: 0 }]))).toEqual(['empty', 'a']);
  });
});
