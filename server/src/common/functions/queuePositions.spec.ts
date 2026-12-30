import { describe, expect, it, vi } from 'vitest';
import {
  asEntityManager,
  createMockEntityManager,
} from '../../test-utils/mock-entity-manager';
import { queuePositions } from './queuePositions';

describe('queuePositions', () => {
  const mockEm = (rows: { key: number; position: number }[]) => {
    const execute = vi.fn().mockResolvedValue(rows);
    const em = asEntityManager(
      Object.assign(createMockEntityManager(), { execute }),
    );
    return { em, execute };
  };

  it('skips the query when nothing is queued', async () => {
    const { em, execute } = mockEm([]);
    await expect(queuePositions(em, 'lab_run', [])).resolves.toEqual(new Map());
    expect(execute).not.toHaveBeenCalled();
  });

  it('keys positions by the id asked about, leaving out rows no longer queued', async () => {
    const { em, execute } = mockEm([{ key: 7, position: 3 }]);
    const positions = await queuePositions(em, 'grading_run', [7, 8]);
    expect(positions.get(7)).toBe(3);
    expect(positions.has(8)).toBe(false);
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('in (?, ?)'), [
      expect.any(Date),
      7,
      8,
    ]);
  });

  it('can look runs up by submission', async () => {
    const { em, execute } = mockEm([]);
    await queuePositions(em, 'grading_run', [5], 'submission_id');
    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining('select "submission_id" as "key"'),
      [expect.any(Date), 5],
    );
  });
});
