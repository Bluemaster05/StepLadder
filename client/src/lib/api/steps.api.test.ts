import { describe, expect, it, vi } from 'vitest';
import { updateStep } from './steps.api';

const { patch } = vi.hoisted(() => ({
  patch: vi.fn<(url: string, init: { body: FormData }) => Promise<object>>(),
}));

vi.mock('./client-settings/client', () => ({ client: { PATCH: patch } }));

describe('updateStep', () => {
  it('sends an empty passing score to clear it', async () => {
    patch.mockResolvedValue({ error: {} });

    await updateStep(1, { min_score: null, title: 'Step' });

    const { body } = patch.mock.calls[0][1];
    expect(body.get('min_score')).toBe('');
    expect(body.get('title')).toBe('Step');
  });
});
