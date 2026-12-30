import { StreamableFile } from '@nestjs/common';
import { Readable } from 'stream';
import {
  MAX_BODY_CHARS,
  MAX_JSON_TEXT_CHARS,
  REDACTED,
  redactHeaders,
  redactValue,
  serializeBody,
  truncate,
} from './redact';

describe('redactValue', () => {
  it('replaces secret fields at any depth', () => {
    expect(
      redactValue({
        email: 'a@b.c',
        password: 'hunter2',
        nested: { refreshToken: 'x', list: [{ apiKey: 'k', ok: 1 }] },
        hashedPassword: 'h',
      }),
    ).toEqual({
      email: 'a@b.c',
      password: REDACTED,
      nested: { refreshToken: REDACTED, list: [{ apiKey: REDACTED, ok: 1 }] },
      hashedPassword: REDACTED,
    });
  });

  it('keeps the start of long lists, however long they claim to be', () => {
    const list: unknown[] = ['a'];
    list.length = 4_000_000_000;
    expect(redactValue(list)).toHaveLength(1000);
  });

  it('uses toJSON, like the response serializer', () => {
    const entity = { toJSON: () => ({ id: 1, tokenHash: 'secret' }) };
    expect(redactValue(entity)).toEqual({ id: 1, tokenHash: REDACTED });
  });

  it('stops at very deep nesting', () => {
    let value: Record<string, unknown> = { leaf: true };
    for (let i = 0; i < 20; i++) value = { child: value };
    expect(JSON.stringify(redactValue(value))).toContain('[nested too deep]');
  });
});

describe('redactHeaders', () => {
  it("drops the token of an email link from the page's address", () => {
    expect(
      redactHeaders({ referer: 'https://x.edu/reset-password?token=abc#t' }),
    ).toEqual({ referer: 'https://x.edu/reset-password' });
  });

  it('hides auth headers and cookies and flattens lists', () => {
    expect(
      redactHeaders({
        authorization: 'Bearer abc',
        cookie: 'access_token=abc',
        'x-csrf-token': 't',
        'set-cookie': ['a=1', 'b=2'],
        accept: ['text/html', 'application/json'],
        'content-length': 12,
        'x-missing': undefined,
      }),
    ).toEqual({
      authorization: REDACTED,
      cookie: REDACTED,
      'x-csrf-token': REDACTED,
      'set-cookie': REDACTED,
      accept: 'text/html, application/json',
      'content-length': '12',
    });
  });
});

describe('serializeBody', () => {
  it('is null when there was no body', () => {
    expect(serializeBody(undefined)).toBeNull();
    expect(serializeBody(null)).toBeNull();
    expect(serializeBody('')).toBeNull();
  });

  it('describes files and binary data instead of storing them', () => {
    expect(serializeBody(new StreamableFile(Readable.from(['x'])))).toBe(
      '[file download]',
    );
    expect(serializeBody(Buffer.from('abc'))).toBe('[binary, 3 bytes]');
  });

  it('redacts and caps JSON bodies', () => {
    expect(serializeBody({ password: 'p', name: 'n' })).toBe(
      `{"password":"${REDACTED}","name":"n"}`,
    );
    const big = serializeBody({ text: 'x'.repeat(MAX_BODY_CHARS * 2) });
    expect(big?.length).toBeLessThan(MAX_BODY_CHARS + 100);
    expect(big).toContain('more characters]');
  });

  it('redacts JSON that arrived as text, and keeps other text as sent', () => {
    expect(serializeBody('{"password":"p","ok":1}')).toBe(
      `{"password":"${REDACTED}","ok":1}`,
    );
    expect(serializeBody('plain text, not JSON')).toBe('plain text, not JSON');
    expect(serializeBody('"just a string"')).toBe('"just a string"');
  });

  it("doesn't parse text too big to be worth it, just caps it", () => {
    const huge = `{"password":"p","pad":"${'x'.repeat(MAX_JSON_TEXT_CHARS)}"}`;
    const parse = vi.spyOn(JSON, 'parse');
    const stored = serializeBody(huge);
    expect(parse).not.toHaveBeenCalled();
    parse.mockRestore();
    expect(stored?.startsWith('{"password":"p"')).toBe(true);
    expect(stored).toContain('more characters]');
  });

  it("doesn't throw on bodies JSON can't represent", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    // The depth limit cuts the cycle before JSON.stringify sees it
    expect(serializeBody(cyclic)).toContain('[nested too deep]');
    expect(serializeBody({ big: BigInt(1) })).toBe(
      '[could not serialize body]',
    );
  });
});

describe('truncate', () => {
  it('leaves short text alone', () => {
    expect(truncate('abc', 5)).toBe('abc');
    expect(truncate('abcdefg', 5)).toBe('abcde… [2 more characters]');
  });
});
