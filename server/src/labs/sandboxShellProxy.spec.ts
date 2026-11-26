import { cookieValue, isAllowedOrigin } from './sandboxShellProxy';

describe('cookieValue', () => {
  it('finds one cookie among several', () => {
    expect(cookieValue('a=1; access_token=abc.def; b=2', 'access_token')).toBe(
      'abc.def',
    );
  });

  it('is null when the cookie is missing', () => {
    expect(cookieValue('a=1', 'access_token')).toBeNull();
    expect(cookieValue(undefined, 'access_token')).toBeNull();
  });
});

describe('isAllowedOrigin', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('allows only the client origins CORS allows', () => {
    vi.stubEnv('CORS_ORIGIN', 'http://localhost:3000, https://app.example.edu');
    expect(isAllowedOrigin('https://app.example.edu')).toBe(true);
    expect(isAllowedOrigin('https://evil.example')).toBe(false);
    expect(isAllowedOrigin(undefined)).toBe(false);
  });
});
