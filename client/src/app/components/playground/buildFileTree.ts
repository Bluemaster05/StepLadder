import type { CheckpointEntryDto } from './types';

export interface TreeNode {
  /** The last part of the path */
  name: string;
  path: string;
  /** Missing for a folder that is only known from the files in it */
  entry: CheckpointEntryDto | null;
  children: TreeNode[];
}

/** Nests a checkpoint's flat list of paths into folders, keeping its order. */
export function buildFileTree(entries: CheckpointEntryDto[]): TreeNode[] {
  const roots: TreeNode[] = [];
  const byPath = new Map<string, TreeNode>();

  const nodeFor = (path: string): TreeNode => {
    const known = byPath.get(path);
    if (known) return known;
    const slash = path.lastIndexOf('/');
    const node: TreeNode = { name: path.slice(slash + 1), path, entry: null, children: [] };
    byPath.set(path, node);
    if (slash > 0) nodeFor(path.slice(0, slash)).children.push(node);
    else roots.push(node);
    return node;
  };

  for (const entry of entries) nodeFor(entry.path.replace(/\/+$/, '')).entry = entry;
  return roots;
}
