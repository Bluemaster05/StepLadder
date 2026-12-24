import { trustProxySetting } from './trustProxy';

describe('trustProxySetting', () => {
  it.each(['', '  '])('trusts nothing for %j', (value) => {
    expect(trustProxySetting(value)).toBeNull();
  });

  it('reads a number as a count of proxies', () => {
    expect(trustProxySetting('1')).toBe(1);
  });

  it('passes addresses through', () => {
    expect(trustProxySetting('loopback, 10.0.0.0/8')).toBe(
      'loopback, 10.0.0.0/8',
    );
  });
});
