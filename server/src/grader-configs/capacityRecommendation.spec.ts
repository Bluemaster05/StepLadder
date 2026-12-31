import { describe, it, expect } from 'vitest';
import {
  hostReserveMemoryMb,
  recommendCapacity,
} from './capacityRecommendation';
import { clampConcurrency, parseConcurrencyUpdate } from './concurrencySync';

describe('recommendCapacity', () => {
  it('picks conservative small-server defaults for 2 vCPU / 4 GB RAM', () => {
    const rec = recommendCapacity(2, 4 * 1024);
    expect(rec).toMatchObject({
      gradingConcurrency: 1,
      sandboxConcurrency: 1,
      graderCpuLimit: 1,
      maxSandboxSessions: 1,
      maxGraderMemoryMb: 1024,
      maxBuildMemoryMb: 1024,
    });
    // 256 MB + 512 MB, and the overhead of two containers
    expect(rec.summary).toContain('Only one run fits in memory at a time');
    expect(recommendCapacity(4, 8 * 1024).summary).not.toContain('Only one');
  });

  it('scales cleanly for 4 vCPU / 8 GB RAM', () => {
    const rec = recommendCapacity(4, 8 * 1024);
    expect(rec).toMatchObject({
      gradingConcurrency: 2,
      sandboxConcurrency: 1,
      graderCpuLimit: 1,
      maxGraderMemoryMb: 2048,
      maxBuildMemoryMb: 2048,
    });
    expect(rec.maxSandboxSessions).toBeGreaterThanOrEqual(2);
  });

  it('scales cleanly for 8 vCPU / 16 GB RAM', () => {
    const rec = recommendCapacity(8, 16 * 1024);
    expect(rec).toMatchObject({
      gradingConcurrency: 6,
      sandboxConcurrency: 2,
      graderCpuLimit: 1.5,
      maxSandboxSessions: 6,
    });
  });

  it('never suggests fewer grading slots for more cores', () => {
    const slots = [2, 4, 5, 6, 7, 8, 10, 12, 16, 24, 32].map(
      (cores) => recommendCapacity(cores, 64 * 1024).gradingConcurrency,
    );
    expect(slots).toEqual([...slots].sort((a, b) => a - b));
  });

  it('caps active slots by RAM when graders need 2 GB each', () => {
    const light = recommendCapacity(8, 16 * 1024, {
      typicalGraderMemoryMb: 512,
    });
    const heavy = recommendCapacity(8, 16 * 1024, {
      typicalGraderMemoryMb: 2048,
    });
    expect(heavy.gradingConcurrency).toBeLessThan(light.gradingConcurrency);
    expect(heavy.summary).toContain('memory');
  });

  it('counts the student container of each run', () => {
    const slots = (typicalStudentMemoryMb: number) =>
      recommendCapacity(8, 16 * 1024, { typicalStudentMemoryMb })
        .gradingConcurrency;
    expect(slots(2048)).toBeLessThan(slots(256));
  });

  it('reserves more host memory on larger servers', () => {
    expect(hostReserveMemoryMb(4096)).toBe(2048);
    expect(hostReserveMemoryMb(8192)).toBe(3072);
    expect(hostReserveMemoryMb(16384)).toBe(4096);
  });
});

describe('concurrencySync helpers', () => {
  it('parses valid concurrency payloads and rejects malformed ones', () => {
    expect(
      parseConcurrencyUpdate(
        JSON.stringify({ gradingConcurrency: 4, sandboxConcurrency: 2 }),
      ),
    ).toEqual({ gradingConcurrency: 4, sandboxConcurrency: 2 });

    expect(parseConcurrencyUpdate('not json')).toBeNull();
    expect(
      parseConcurrencyUpdate(
        JSON.stringify({ gradingConcurrency: 0, sandboxConcurrency: 2 }),
      ),
    ).toBeNull();
    expect(
      parseConcurrencyUpdate(
        JSON.stringify({ gradingConcurrency: 1.5, sandboxConcurrency: 1 }),
      ),
    ).toBeNull();
  });

  it('clamps invalid concurrency values to the fallback', () => {
    expect(clampConcurrency(4, 1)).toBe(4);
    expect(clampConcurrency(0, 1)).toBe(1);
    expect(clampConcurrency(Number.NaN, 2)).toBe(2);
  });
});
