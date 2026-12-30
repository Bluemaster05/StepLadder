import * as readline from 'readline/promises';
import { Writable } from 'stream';

/**
 * A password typed at a prompt, which doesn't show it, or piped in. Given on the command line
 * instead, it stays in the shell's history and shows in the list of running programs.
 */
export async function readPassword(
  prompt: string,
  input: NodeJS.ReadStream = process.stdin,
): Promise<string> {
  const silent = new Writable({
    write: (_chunk, _encoding, done) => done(),
  });
  const lines = readline.createInterface({
    input,
    output: silent,
    terminal: input.isTTY,
  });
  if (input.isTTY) process.stderr.write(prompt);
  try {
    // Also ends when the input does, with nothing typed
    for await (const line of lines) return line;
    return '';
  } finally {
    lines.close();
    if (input.isTTY) process.stderr.write('\n');
  }
}
