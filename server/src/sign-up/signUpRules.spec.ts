import { domainOf, normalizeDomain, signUpRulesEnforced } from './signUpRules';

describe('sign-up rules', () => {
  it('are only enforced in production', () => {
    expect(signUpRulesEnforced({ NODE_ENV: 'production' })).toBe(true);
    expect(signUpRulesEnforced({ NODE_ENV: 'develop' })).toBe(false);
    expect(signUpRulesEnforced({ NODE_ENV: undefined })).toBe(false);
  });

  it.each([
    [' @Example.EDU ', 'example.edu'],
    ['students.example.edu', 'students.example.edu'],
    ['ada@example.edu', null],
    ['https://example.edu', null],
    ['*.edu', null],
    ['edu', null],
    ['', null],
  ])('reads %j as %j', (value, domain) => {
    expect(normalizeDomain(value)).toBe(domain);
  });

  it('goes by what follows the last @', () => {
    expect(domainOf('Ada@Example.edu ')).toBe('example.edu');
    expect(domainOf('"a@example.edu"@evil.com')).toBe('evil.com');
  });
});
