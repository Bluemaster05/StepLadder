import { MAX_COLORED_LENGTH, type CodeLine, type ColorReply, type ColorRequest } from './types';

/** Includes loading Shiki and the language the first time. */
const TIME_LIMIT_MS = 8000;

let worker: Worker | null = null;
let lastId = 0;
const waiting = new Map<number, (lines: CodeLine[] | null) => void>();

function stopWorker(): void {
  worker?.terminate();
  worker = null;
  for (const resolve of waiting.values()) resolve(null);
  waiting.clear();
}

function startWorker(): Worker {
  const started = new Worker(new URL('./codeColors.worker.ts', import.meta.url), { type: 'module' });
  started.addEventListener('message', (event: MessageEvent<ColorReply>) => {
    waiting.get(event.data.id)?.(event.data.lines);
    waiting.delete(event.data.id);
  });
  started.addEventListener('error', stopWorker);
  return started;
}

/**
 * A file's lines with their syntax colors, or null to show it plain: the language isn't known,
 * the file is long, or it took too long.
 */
export async function codeColors(code: string, path: string): Promise<CodeLine[] | null> {
  if (code.length > MAX_COLORED_LENGTH || typeof Worker === 'undefined') return null;
  worker ??= startWorker();
  const id = ++lastId;
  const { promise, resolve } = Promise.withResolvers<CodeLine[] | null>();
  waiting.set(id, resolve);
  worker.postMessage({ id, code, path } satisfies ColorRequest);
  const timer = setTimeout(stopWorker, TIME_LIMIT_MS);
  try {
    return await promise;
  } finally {
    clearTimeout(timer);
  }
}
