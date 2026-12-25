import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  exportUrl,
  getExportSummary,
  getTransferOptions,
  importTransferFile,
} from '@/lib/api/transfer.api';
import { deferred, failed, ok } from '@/test/api';
import { renderWithSnackbars } from '@/test/snackbars';
import TeacherTransferPage from './page';

vi.mock('@/lib/api/transfer.api');

const OPTIONS = {
  courses: [
    { id: 1, title: 'Algorithms', semester: 'Fall', year: 2026, archived: false, assignmentCount: 3 },
    { id: 2, title: 'Old course', semester: null, year: null, archived: true, assignmentCount: 1 },
  ],
  labs: [{ id: 5, name: 'Loop grader', sampleCount: 2 }],
  configs: [],
  maxImportMb: 1,
};
const file = (size = 10) => new File([new Uint8Array(size)], 'mine.stepladder');
const picker = () => screen.getByLabelText<HTMLInputElement>('Choose file');

describe('TeacherTransferPage', () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getTransferOptions).mockResolvedValue(ok(OPTIONS));
    vi.mocked(exportUrl).mockReturnValue('http://localhost/export');
  });

  it('exports only what is ticked, and passes on what would be left out', async () => {
    vi.mocked(getExportSummary).mockResolvedValue(
      ok({ fileName: 'Algorithms.stepladder', bytes: 2048, warnings: ['A file is missing'] })
    );
    render(<TeacherTransferPage />);
    const exportButton = await screen.findByRole<HTMLButtonElement>('button', { name: 'Export' });
    expect(exportButton.disabled).toBe(true);
    expect(screen.getByText('1 assignment · Archived')).toBeTruthy();

    await userEvent.click(screen.getByRole('checkbox', { name: /Algorithms/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Select all playground labs' }));
    await userEvent.click(exportButton);

    const selection = { courseIds: [1], labIds: [5], configIds: [] };
    expect(getExportSummary).toHaveBeenCalledWith(selection);
    expect(exportUrl).toHaveBeenCalledWith(selection);
    expect(click).toHaveBeenCalledOnce();
    expect(await screen.findByText(/Downloading "Algorithms.stepladder" \(up to 2.0 KB\)/)).toBeTruthy();
    expect(screen.getByText('A file is missing')).toBeTruthy();
  });

  it('pages a long list, and selects across every page', async () => {
    const courses = Array.from({ length: 23 }, (_, i) => ({ ...OPTIONS.courses[0], id: i + 1, title: `Course ${i + 1}` }));
    vi.mocked(getTransferOptions).mockResolvedValue(ok({ ...OPTIONS, courses }));
    render(<TeacherTransferPage />);
    await screen.findByText('Course 1');
    await userEvent.click(screen.getAllByRole('checkbox')[0]);
    expect(screen.queryByText('Course 11')).toBeNull();
    await userEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Course 11')).toBeTruthy();
    expect(screen.getByText('1 selected')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Select all courses' }));
    expect(screen.getByText('23 selected')).toBeTruthy();
  });

  it('downloads nothing when the export is refused', async () => {
    vi.mocked(getExportSummary).mockResolvedValue(failed('Something you chose no longer exists.'));
    renderWithSnackbars(<TeacherTransferPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Select all courses' }));
    await userEvent.click(screen.getByRole('button', { name: 'Export' }));
    expect(await screen.findByText('Something you chose no longer exists.')).toBeTruthy();
    expect(click).not.toHaveBeenCalled();
  });

  it('imports a file, links to what was added and refreshes the lists', async () => {
    const reply = deferred<Awaited<ReturnType<typeof importTransferFile>>>();
    vi.mocked(importTransferFile).mockReturnValue(reply.promise);
    const updated = vi.fn();
    window.addEventListener('courses-updated', updated);
    render(<TeacherTransferPage />);
    await screen.findByText('Algorithms');
    await userEvent.upload(picker(), file());
    expect(screen.getByRole('status').textContent).toContain('Importing mine.stepladder');

    reply.resolve(
      ok({
        courses: [{ id: 9, title: 'Databases', assignmentCount: 2, stepCount: 6 }],
        labs: [],
        configs: [{ id: 4, name: 'SQL', reused: true }],
        warnings: ['Its time limit was lowered'],
      })
    );
    const done = (await screen.findByText('Import complete')).parentElement;
    if (!done) throw new Error('No import result');
    expect(within(done).getByRole('link', { name: 'Databases' }).getAttribute('href')).toBe('/teacher/courses/9');
    expect(within(done).getByText('Course · 2 assignments, 6 steps')).toBeTruthy();
    expect(within(done).getByText(/Reused existing/)).toBeTruthy();
    expect(screen.getByText('Its time limit was lowered')).toBeTruthy();
    await waitFor(() => expect(getTransferOptions).toHaveBeenCalledTimes(2));
    expect(updated).toHaveBeenCalledOnce();
    window.removeEventListener('courses-updated', updated);
  });

  it('lists every reason an import was refused', async () => {
    vi.mocked(importTransferFile).mockResolvedValue(failed('First problem\nSecond problem'));
    renderWithSnackbars(<TeacherTransferPage />);
    await screen.findByText('Algorithms');
    await userEvent.upload(picker(), file());
    expect(await screen.findByText('First problem')).toBeTruthy();
    expect(screen.getByText('Second problem')).toBeTruthy();
    expect(screen.queryByText('Import complete')).toBeNull();
  });

  it('refuses a file over the limit without uploading it', async () => {
    renderWithSnackbars(<TeacherTransferPage />);
    await screen.findByText('Algorithms');
    await userEvent.upload(picker(), file(1024 * 1024 + 1));
    expect(await screen.findByText(/exceeds this server's 1 MB import limit/)).toBeTruthy();
    expect(importTransferFile).not.toHaveBeenCalled();
  });
});
