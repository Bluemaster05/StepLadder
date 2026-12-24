import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkApiFile } from '@/lib/api/files.api';
import { getNotifications } from '@/lib/notifications';
import { failed, ok } from '@/test/api';
import { useApiFileLinks } from './useApiFileLinks';

vi.mock('@/lib/api/files.api', () => ({
  checkApiFile: vi.fn(),
  isApiUrl: (href: string) => href.includes('/api/'),
}));

/** Clicks a link and says which addresses the browser would have gone to. */
async function clickLink(href: string): Promise<string[]> {
  const followed: string[] = [];
  const record = (e: MouseEvent) => {
    if (!e.defaultPrevented && e.target instanceof HTMLAnchorElement) followed.push(e.target.href);
    e.preventDefault();
  };
  window.addEventListener('click', record);
  const link = document.createElement('a');
  link.href = href;
  document.body.append(link);
  await act(async () => link.click());
  link.remove();
  window.removeEventListener('click', record);
  return followed;
}

describe('useApiFileLinks', () => {
  const FILE = 'http://localhost:4000/api/submissions/4/file';
  beforeEach(() => {
    renderHook(() => useApiFileLinks());
  });

  it('follows a link to a file that can be opened', async () => {
    vi.mocked(checkApiFile).mockResolvedValue(ok(undefined));
    expect(await clickLink(FILE)).toEqual([FILE]);
    expect(checkApiFile).toHaveBeenCalledOnce();
  });

  it('stays on the page and says why when it cannot', async () => {
    vi.mocked(checkApiFile).mockResolvedValue(failed('Could not open the file'));
    expect(await clickLink(FILE)).toEqual([]);
    expect(getNotifications().map((item) => item.message)).toEqual(['Could not open the file']);
  });

  it('leaves links to pages alone', async () => {
    expect(await clickLink('http://localhost/teacher/jobs')).toEqual(['http://localhost/teacher/jobs']);
    expect(checkApiFile).not.toHaveBeenCalled();
  });
});
