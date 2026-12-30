import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { getCourseMute, setCourseMute } from '@/lib/api/courses.api';
import { useCourseMute } from '@/lib/hooks/useCourseMute';
import { failed, ok } from '@/test/api';
import { renderWithSnackbars } from '@/test/snackbars';
import { CourseMutePanel } from './CourseMutePanel';

vi.mock('@/lib/api/courses.api');

function Panel() {
  return <CourseMutePanel mute={useCourseMute(7)} audience="student" />;
}
const toggle = () => screen.findByRole<HTMLInputElement>('switch');

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getCourseMute).mockResolvedValue(ok({ muted: false }));
});

it('mutes the course, and goes back when that fails', async () => {
  vi.mocked(setCourseMute).mockResolvedValueOnce(ok({ muted: true }));
  renderWithSnackbars(<Panel />);
  expect((await toggle()).checked).toBe(false);
  fireEvent.click(await toggle());
  await waitFor(async () => expect((await toggle()).disabled).toBe(false));
  expect((await toggle()).checked).toBe(true);
  expect(setCourseMute).toHaveBeenLastCalledWith(7, true);

  vi.mocked(setCourseMute).mockResolvedValueOnce(failed('Server is busy'));
  fireEvent.click(await toggle());
  await screen.findByText('Server is busy');
  expect(setCourseMute).toHaveBeenLastCalledWith(7, false);
  expect((await toggle()).checked).toBe(true);
});

it("offers a retry instead of a switch when it can't load", async () => {
  vi.mocked(getCourseMute).mockResolvedValueOnce(failed('No luck'));
  renderWithSnackbars(<Panel />);
  await screen.findByText('No luck');
  expect(screen.queryByRole('switch')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect((await toggle()).checked).toBe(false);
});
