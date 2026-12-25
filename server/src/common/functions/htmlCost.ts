import { Parser } from 'htmlparser2';

// Cleaning gets slower with every element, and with how deep each one sits. Measured, these
// limits keep it to a few seconds; without them 100 KB of nested tags takes minutes, and
// nothing else in the process runs meanwhile
const MAX_DEPTH = 500;
const MAX_ATTRIBUTES_PER_TAG = 1000;
const MAX_COST = 200_000;
/** An element this deep takes about twice as long as one at the top. */
const DEPTH_THAT_DOUBLES_COST = 60;
const CHUNK_CHARS = 16 * 1024;

/** Whether cleaning this HTML would hold up the whole process. Quick for any input. */
export function isTooComplexHtml(html: string): boolean {
  let depth = 0;
  let cost = 0;
  let attributes = 0;
  let tooComplex = false;
  const parser = new Parser({
    onopentagname() {
      depth++;
      attributes = 0;
      cost += 1 + depth / DEPTH_THAT_DOUBLES_COST;
      if (depth > MAX_DEPTH || cost > MAX_COST) tooComplex = true;
    },
    onattribute() {
      if (++attributes > MAX_ATTRIBUTES_PER_TAG) tooComplex = true;
    },
    onclosetag() {
      depth--;
    },
  });
  // In pieces, to stop soon after it turns out too complex
  for (let i = 0; i < html.length && !tooComplex; i += CHUNK_CHARS) {
    parser.write(html.slice(i, i + CHUNK_CHARS));
  }
  return tooComplex;
}
