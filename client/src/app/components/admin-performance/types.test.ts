import { describe, expect, it } from 'vitest';
import {
  dbShare,
  draftToLimits,
  endpointHint,
  groupEndpoints,
  limitsToDraft,
  performanceFiltersFromSearchParams,
  performanceFiltersToSearchParams,
  sortEndpoints,
  type EndpointPerformanceDto,
} from './types';

function endpoint(overrides: Partial<EndpointPerformanceDto>): EndpointPerformanceDto {
  return {
    method: 'GET',
    route: '/api/steps/:id',
    controller: 'Steps',
    totalMs: 1000,
    count: 10,
    p50Ms: 100,
    p95Ms: 100,
    p99Ms: 100,
    maxMs: 100,
    slowCount: 0,
    flaggedCount: 0,
    limits: { slowRequestMs: null, flagOverMs: null },
    errorCount: 0,
    avgMs: 100,
    avgDbMs: 20,
    avgQueries: 3,
    ...overrides,
  };
}

describe('performance filters', () => {
  it('survive a round trip through the URL', () => {
    const filters = {
      range: '7d' as const,
      endpoint: { method: 'GET' as const, route: '/api/steps/:id' },
    };
    expect(performanceFiltersFromSearchParams(performanceFiltersToSearchParams(filters))).toEqual(filters);
  });

  it('fall back to the last day of every endpoint', () => {
    expect(performanceFiltersFromSearchParams(new URLSearchParams('range=all&route=/api'))).toEqual({
      range: '24h',
      endpoint: null,
    });
  });
});

describe('endpoints', () => {
  it('sort highest first, with unmeasured ones last', () => {
    const a = endpoint({ route: 'a', avgDbMs: 10 });
    const b = endpoint({ route: 'b', avgDbMs: 90 });
    const c = endpoint({ route: 'c', avgMs: 0, avgDbMs: 0 });
    expect(dbShare(c)).toBeNull();
    expect(sortEndpoints([c, a, b], 'dbShare').map((e) => e.route)).toEqual(['b', 'a', 'c']);
  });

  it('group by controller, weighing averages by how often each endpoint is used', () => {
    const sections = groupEndpoints([
      endpoint({ count: 30, avgQueries: 2, p99Ms: 100, totalMs: 10 }),
      endpoint({ count: 10, avgQueries: 6, p99Ms: 900, totalMs: 20 }),
      endpoint({ route: null, controller: null }),
    ]);
    expect(sections.map((s) => [s.name, s.endpoints.length])).toEqual([
      ['Steps', 2],
      ['Other', 1],
    ]);
    expect(sections[0]).toMatchObject({ count: 40, avgQueries: 3, p99Ms: 900, totalMs: 30 });
  });

  it('get a hint only when their numbers point somewhere', () => {
    expect(endpointHint(endpoint({}), 1000)).toBeNull();
    expect(endpointHint(endpoint({ avgQueries: 40 }), 1000)).toMatch(/many queries/);
    expect(endpointHint(endpoint({ p95Ms: 2000, avgDbMs: 80 }), 1000)).toMatch(/waiting on the database/);
    expect(endpointHint(endpoint({ p95Ms: 2000, avgDbMs: 5 }), 1000)).toMatch(/outside the database/);
  });

  it('are judged by their own slow limit when they have one', () => {
    const limits = { slowRequestMs: 5000, flagOverMs: null };
    expect(endpointHint(endpoint({ p95Ms: 2000, limits }), 1000)).toBeNull();
    expect(endpointHint(endpoint({ p95Ms: 6000, limits }), 1000)).not.toBeNull();
  });
});

describe('endpoint limits', () => {
  it('survive a round trip through the form', () => {
    for (const limits of [
      { slowRequestMs: null, flagOverMs: null },
      { slowRequestMs: 5000, flagOverMs: 10_000 },
    ]) {
      expect(draftToLimits(limitsToDraft(limits))).toEqual(limits);
    }
  });

  it('ignore the flag time while flagging is off, and refuse unusable numbers', () => {
    expect(draftToLimits({ slowRequestMs: '', flag: false, flagOverMs: '300' })).toEqual({
      slowRequestMs: null,
      flagOverMs: null,
    });
    expect(draftToLimits({ slowRequestMs: '', flag: true, flagOverMs: '' })).toBeNull();
    expect(draftToLimits({ slowRequestMs: '1.5', flag: false, flagOverMs: '' })).toBeNull();
  });
});
