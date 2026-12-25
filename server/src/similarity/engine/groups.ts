/** Puts things that are joined, directly or through others, in one group (union-find). */
export class Groups {
  private readonly parents = new Map<number, number>();

  /** The lowest member of the group, so a group keeps its name when it's worked out again. */
  find(member: number): number {
    let root = member;
    for (;;) {
      const parent = this.parents.get(root);
      if (parent === undefined || parent === root) break;
      root = parent;
    }
    // Point everything on the way straight at the root, so the next look is short
    let at = member;
    while (at !== root) {
      const next = this.parents.get(at) ?? root;
      this.parents.set(at, root);
      at = next;
    }
    return root;
  }

  join(a: number, b: number): void {
    const rootA = this.find(a);
    const rootB = this.find(b);
    this.parents.set(rootA, Math.min(rootA, rootB));
    this.parents.set(rootB, Math.min(rootA, rootB));
  }

  /** Members in the biggest group; 0 without any. */
  largestSize(): number {
    const sizes = new Map<number, number>();
    let largest = 0;
    for (const member of [...this.parents.keys()]) {
      const root = this.find(member);
      const size = (sizes.get(root) ?? 0) + 1;
      sizes.set(root, size);
      if (size > largest) largest = size;
    }
    return largest;
  }
}
