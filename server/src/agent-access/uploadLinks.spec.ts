import {
  createUploadCode,
  readUploadCode,
  UPLOAD_LINK_TTL_MS,
} from './uploadLinks';

describe('upload links', () => {
  const previous = process.env.JWT_SECRET;
  beforeAll(() => {
    process.env.JWT_SECRET = 'test-secret';
  });
  afterAll(() => {
    process.env.JWT_SECRET = previous;
  });

  const make = (now = 1_000) =>
    createUploadCode(
      { labId: 3, userId: 7, kind: 'grader', agentName: 'Claude' },
      now,
    );

  it('reads back what it signed', () => {
    const { code, link } = make();
    const read = readUploadCode(code, 2_000);
    expect(read).toEqual({ link });
    expect(link.exp).toBe(1_000 + UPLOAD_LINK_TTL_MS);
  });

  it('gives each link its own nonce', () => {
    expect(make().link.nonce).not.toBe(make().link.nonce);
  });

  it('refuses an expired link', () => {
    const { code } = make();
    expect(readUploadCode(code, 1_000 + UPLOAD_LINK_TTL_MS)).toEqual({
      error: expect.stringContaining('expired') as string,
    });
  });

  it('refuses a changed link', () => {
    const { code } = make();
    const [payload, signature] = code.split('.');
    const changed = Buffer.from(
      Buffer.from(payload, 'base64url')
        .toString('utf8')
        .replace('"labId":3', '"labId":4'),
    ).toString('base64url');
    expect(readUploadCode(`${changed}.${signature}`, 2_000)).toEqual({
      error: 'This upload link is not valid',
    });
    expect(readUploadCode('nonsense', 2_000)).toEqual({
      error: 'This upload link is not valid',
    });
  });
});
