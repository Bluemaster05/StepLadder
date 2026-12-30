import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, securityHeaders } from './securityHeaders';

const directive = (policy: string, name: string) =>
  policy.split('; ').find((d) => d === name || d.startsWith(`${name} `));

describe('contentSecurityPolicy', () => {
  it('only connects to the site itself when it serves the API', () => {
    const policy = contentSecurityPolicy({ siteUrl: 'https://labs.example.edu', apiUrl: '' });
    expect(directive(policy, 'connect-src')).toBe("connect-src 'self' wss://labs.example.edu");
    expect(directive(policy, 'script-src')).toBe("script-src 'self' 'unsafe-inline'");
    expect(directive(policy, 'frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(directive(policy, 'img-src')).not.toContain('http:');
    expect(directive(policy, 'upgrade-insecure-requests')).toBeDefined();
  });

  it('adds the API when it is somewhere else, and allows http on an http site', () => {
    const policy = contentSecurityPolicy({ apiUrl: 'http://localhost:4000' });
    expect(directive(policy, 'connect-src')).toBe("connect-src 'self' http://localhost:4000 ws://localhost:4000");
    expect(directive(policy, 'img-src')).toContain('http:');
    expect(directive(policy, 'upgrade-insecure-requests')).toBeUndefined();
  });

  it('has no line breaks or empty values, which a header cannot hold', () => {
    for (const { value } of securityHeaders({ siteUrl: 'https://x.edu', apiUrl: '' })) {
      expect(value).toMatch(/^[ -~]+$/);
    }
  });
});
