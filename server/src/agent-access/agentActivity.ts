/**
 * Pure helpers for recording agents' MCP tool calls: shorten what's kept, and work out
 * which lab a call was about.
 */

/** Longest text kept from one argument value. */
export const MAX_ARG_CHARS = 300;
/** Longest tool name kept. Ours are far shorter, but a call can name anything. */
export const MAX_TOOL_NAME_CHARS = 100;
/** Most items kept from one argument list. */
export const MAX_ARG_ITEMS = 30;
/** How much of a tool's reply is kept. */
export const MAX_RESULT_CHARS = 2000;

/** Tool arguments with long text and long lists cut down, keeping their shape. */
export function shortenArgs(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') {
    return value.length > MAX_ARG_CHARS
      ? `${value.slice(0, MAX_ARG_CHARS)}… [${value.length - MAX_ARG_CHARS} more characters]`
      : value;
  }
  if (depth > 5) return '[…]';
  if (Array.isArray(value)) {
    const kept = value
      .slice(0, MAX_ARG_ITEMS)
      .map((item) => shortenArgs(item, depth + 1));
    return value.length > MAX_ARG_ITEMS
      ? [...kept, `[${value.length - MAX_ARG_ITEMS} more]`]
      : kept;
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        shortenArgs(item, depth + 1),
      ]),
    );
  }
  return value;
}

/** The start of a reply, saying how much was cut. */
export function shortenResult(text: string): string {
  return text.length > MAX_RESULT_CHARS
    ? `${text.slice(0, MAX_RESULT_CHARS)}… [${text.length - MAX_RESULT_CHARS} more characters]`
    : text;
}

function numberField(value: unknown, field: string): number | null {
  if (typeof value !== 'object' || value === null || !(field in value)) {
    return null;
  }
  const found: unknown = Reflect.get(value, field);
  return typeof found === 'number' && Number.isInteger(found) ? found : null;
}

/** The labId argument, if the call names a lab. */
export function labIdArg(args: unknown): number | null {
  return numberField(args, 'labId');
}

/** The sessionId argument, if the call names a shell. */
export function sessionIdArg(args: unknown): number | null {
  return numberField(args, 'sessionId');
}

/** For create_lab: the new lab's id, from the tool's JSON reply. */
export function createdLabId(tool: string, resultText: string): number | null {
  if (tool !== 'create_lab') return null;
  try {
    return numberField(JSON.parse(resultText), 'id');
  } catch {
    return null;
  }
}

/** A tools/call request in an MCP message (or batch). */
export interface ToolCallRequest {
  id: string | number;
  name: string;
  args: unknown;
}

function asToolCall(message: unknown): ToolCallRequest | null {
  if (
    typeof message !== 'object' ||
    message === null ||
    !('method' in message) ||
    message.method !== 'tools/call' ||
    !('id' in message) ||
    (typeof message.id !== 'string' && typeof message.id !== 'number') ||
    !('params' in message) ||
    typeof message.params !== 'object' ||
    message.params === null ||
    !('name' in message.params) ||
    typeof message.params.name !== 'string'
  ) {
    return null;
  }
  const args: unknown =
    'arguments' in message.params ? message.params.arguments : undefined;
  return {
    id: message.id,
    name: message.params.name.slice(0, MAX_TOOL_NAME_CHARS),
    args,
  };
}

/** The tool calls in a request body: one message or a batch. */
export function toolCallsIn(body: unknown): ToolCallRequest[] {
  const messages: unknown[] = Array.isArray(body) ? body : [body];
  return messages
    .map(asToolCall)
    .filter((call): call is ToolCallRequest => call !== null);
}

/** How a reply to a tool call went, and its text; null when it isn't one. */
export function toolReply(
  message: unknown,
): { id: string | number; ok: boolean; text: string } | null {
  if (
    typeof message !== 'object' ||
    message === null ||
    !('id' in message) ||
    (typeof message.id !== 'string' && typeof message.id !== 'number')
  ) {
    return null;
  }
  const id = message.id;
  if ('error' in message) {
    const error = message.error;
    const text =
      typeof error === 'object' &&
      error !== null &&
      'message' in error &&
      typeof error.message === 'string'
        ? error.message
        : 'The call failed';
    return { id, ok: false, text };
  }
  if (!('result' in message)) return null;
  const result = message.result;
  if (typeof result !== 'object' || result === null) {
    return { id, ok: true, text: '' };
  }
  const isError = 'isError' in result && result.isError === true;
  const content: unknown = 'content' in result ? result.content : [];
  const text = (Array.isArray(content) ? content : [])
    .map((part: unknown) =>
      typeof part === 'object' &&
      part !== null &&
      'text' in part &&
      typeof part.text === 'string'
        ? part.text
        : '',
    )
    .join('\n');
  return { id, ok: !isError, text };
}
