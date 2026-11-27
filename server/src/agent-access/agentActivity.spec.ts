import {
  MAX_ARG_CHARS,
  MAX_ARG_ITEMS,
  MAX_RESULT_CHARS,
  createdLabId,
  labIdArg,
  sessionIdArg,
  shortenArgs,
  shortenResult,
  toolCallsIn,
  toolReply,
} from './agentActivity';

describe('shortenArgs', () => {
  it('keeps the shape but cuts long text and long lists', () => {
    const args = {
      labId: 3,
      files: [
        { path: 'run.sh', content: 'x'.repeat(MAX_ARG_CHARS + 10) },
        ...Array.from({ length: MAX_ARG_ITEMS + 4 }, (_, i) => ({
          path: `f${i}`,
          content: '',
        })),
      ],
    };
    const short = shortenArgs(args) as { labId: number; files: unknown[] };
    expect(short.labId).toBe(3);
    expect(short.files).toHaveLength(MAX_ARG_ITEMS + 1);
    expect(short.files.at(-1)).toBe('[5 more]');
    expect(JSON.stringify(short.files[0])).toContain('10 more characters');
  });
});

describe('shortenResult', () => {
  it('keeps the start of a long reply', () => {
    expect(shortenResult('ok')).toBe('ok');
    expect(shortenResult('y'.repeat(MAX_RESULT_CHARS + 5))).toMatch(
      /5 more characters\]$/,
    );
  });
});

describe('which lab a call is about', () => {
  it('reads labId and sessionId arguments', () => {
    expect(labIdArg({ labId: 4 })).toBe(4);
    expect(labIdArg({ labId: '4' })).toBeNull();
    expect(labIdArg(undefined)).toBeNull();
    expect(sessionIdArg({ sessionId: 9 })).toBe(9);
  });

  it("reads a new lab's id from create_lab's reply", () => {
    expect(createdLabId('create_lab', '{"id": 12, "name": "x"}')).toBe(12);
    expect(createdLabId('create_lab', 'not json')).toBeNull();
    expect(createdLabId('get_lab', '{"id": 12}')).toBeNull();
  });
});

describe('toolCallsIn', () => {
  it('finds tools/call requests in a message or a batch', () => {
    const call = {
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'get_lab', arguments: { labId: 1 } },
    };
    expect(toolCallsIn(call)).toEqual([
      { id: 7, name: 'get_lab', args: { labId: 1 } },
    ]);
    expect(
      toolCallsIn([
        call,
        { jsonrpc: '2.0', id: 8, method: 'tools/list' },
        { jsonrpc: '2.0', method: 'notifications/initialized' },
      ]),
    ).toHaveLength(1);
    expect(toolCallsIn(null)).toEqual([]);
  });
});

describe('toolReply', () => {
  it('reads a successful reply', () => {
    expect(
      toolReply({
        jsonrpc: '2.0',
        id: 7,
        result: {
          content: [
            { type: 'text', text: 'a' },
            { type: 'text', text: 'b' },
          ],
        },
      }),
    ).toEqual({ id: 7, ok: true, text: 'a\nb' });
  });

  it('reads a tool error and a protocol error as failures', () => {
    expect(
      toolReply({
        id: 7,
        result: {
          isError: true,
          content: [{ type: 'text', text: 'Lab not found' }],
        },
      }),
    ).toEqual({
      id: 7,
      ok: false,
      text: 'Lab not found',
    });
    expect(
      toolReply({ id: 7, error: { code: -32602, message: 'Invalid params' } }),
    ).toEqual({
      id: 7,
      ok: false,
      text: 'Invalid params',
    });
  });

  it('ignores notifications', () => {
    expect(
      toolReply({
        jsonrpc: '2.0',
        method: 'notifications/progress',
        params: {},
      }),
    ).toBeNull();
  });
});
