import { describe, expect, it, vi } from 'vitest';
import { client } from './client-settings/client';
import { updateStep } from './steps.api';

vi.mock('./client-settings/client', () => ({ client: { PATCH: vi.fn() } }));

describe('updateStep', () => {
  it('sends an empty passing score to clear it', async () => {
    vi.mocked(client.PATCH).mockResolvedValue({ data: undefined, error: {} } as never);

    await updateStep(1, { min_score: null, title: 'Step' });

    const body: unknown = vi.mocked(client.PATCH).mock.calls[0][1]?.body;
    if (!(body instanceof FormData)) throw new Error('expected form data');
    expect(body.get('min_score')).toBe('');
    expect(body.get('title')).toBe('Step');
  });
});
