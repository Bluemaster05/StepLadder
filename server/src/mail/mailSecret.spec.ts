import { decryptMailSecret, encryptMailSecret } from './mailSecret';

describe('mail secret', () => {
  const saved = process.env.JWT_SECRET;
  beforeEach(() => {
    process.env.JWT_SECRET = 'test-jwt-secret';
  });
  afterAll(() => {
    process.env.JWT_SECRET = saved;
  });

  it('round-trips, without storing the password in the clear', () => {
    const stored = encryptMailSecret('smtp-p@ss');
    expect(stored).not.toContain('smtp-p@ss');
    expect(decryptMailSecret(stored)).toBe('smtp-p@ss');
  });

  it('encrypts the same password differently each time', () => {
    expect(encryptMailSecret('x')).not.toBe(encryptMailSecret('x'));
  });

  it("can't be read once JWT_SECRET changes, or if it was tampered with", () => {
    const stored = encryptMailSecret('smtp-p@ss');
    const [iv, tag, data] = stored.split('.');
    expect(decryptMailSecret(`${iv}.${tag}.${data.slice(0, -2)}AA`)).toBeNull();

    process.env.JWT_SECRET = 'a-new-secret';
    expect(decryptMailSecret(stored)).toBeNull();
  });
});
