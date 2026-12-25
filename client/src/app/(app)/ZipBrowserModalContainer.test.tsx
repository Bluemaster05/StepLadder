import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getGraderFile,
  getGraderFiles,
  getSubmissionZip,
  getSubmissionZipFile,
  updateGraderFile,
} from '@/lib/api/zip-files.api';
import { deferred, failed, ok } from '@/test/api';
import { renderWithSnackbars } from '@/test/snackbars';
import { ZipBrowserModalContainer } from './ZipBrowserModalContainer';

vi.mock('@/lib/api/zip-files.api');

const entries = [
  { path: 'run.sh', type: 'file', size: 8 },
  { path: 'tests', type: 'dir', size: 0 },
  { path: 'tests/a.py', type: 'file', size: 5 },
];
const file = (path: string, content: string | null, more = {}) => ({
  path,
  size: 8,
  truncated: false,
  binary: false,
  editable: true,
  content,
  ...more,
});

const openSubmission = () =>
  renderWithSnackbars(
    <ZipBrowserModalContainer
      title="code.zip"
      source={{ kind: 'submission', submissionId: 7 }}
      onClose={vi.fn()}
    />
  );

const openGrader = (props: { canEdit?: boolean; onClose?: () => void; onSaved?: () => void } = {}) =>
  renderWithSnackbars(
    <ZipBrowserModalContainer
      title="Tests"
      source={{ kind: 'grader', stepId: 3, canEdit: props.canEdit ?? true }}
      onClose={props.onClose ?? vi.fn()}
      onSaved={props.onSaved}
    />
  );

describe('ZipBrowserModalContainer', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.mocked(getSubmissionZip).mockResolvedValue(ok({ entries, incomplete: false }));
    vi.mocked(getSubmissionZipFile).mockImplementation(async (_, path) => ok(file(path, `text of ${path}`)));
    vi.mocked(getGraderFiles).mockResolvedValue(ok({ entries, incomplete: false, version: '3_1.zip' }));
    vi.mocked(getGraderFile).mockImplementation(async (_, path) => ok(file(path, 'one\r\ntwo')));
    vi.mocked(updateGraderFile).mockResolvedValue(ok({ id: 3, gradingFileName: '3_2.zip' }));
  });

  it("shows a submitted file as text, never as markup, and can't edit it", async () => {
    vi.mocked(getSubmissionZipFile).mockResolvedValue(ok(file('run.sh', '<img src=x onerror=alert(1)>')));
    openSubmission();
    await user.click(await screen.findByTitle('run.sh'));
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('offers another try when the list fails to load', async () => {
    vi.mocked(getSubmissionZip).mockResolvedValueOnce(failed('It broke.'));
    openSubmission();
    expect(await screen.findByText('It broke.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTitle('run.sh')).toBeTruthy();
  });

  it('drops the answer for a file that is no longer picked', async () => {
    const slow = deferred<Awaited<ReturnType<typeof getSubmissionZipFile>>>();
    vi.mocked(getSubmissionZipFile).mockReturnValueOnce(slow.promise);
    openSubmission();
    await user.click(await screen.findByTitle('run.sh'));
    await user.click(screen.getByTitle('tests/a.py'));
    expect(await screen.findByText('text of tests/a.py')).toBeTruthy();
    slow.resolve(ok(file('run.sh', 'too late')));
    await waitFor(() => expect(screen.queryByText('too late')).toBeNull());
  });

  it("saves a grader file with its own line endings, then the next change on the new version", async () => {
    const onSaved = vi.fn();
    openGrader({ onSaved });
    await user.click(await screen.findByTitle('run.sh'));
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    await user.type(screen.getByRole('textbox', { name: 'run.sh' }), '\nthree');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(updateGraderFile).toHaveBeenCalledWith(3, {
      path: 'run.sh',
      version: '3_1.zip',
      content: 'one\r\ntwo\r\nthree',
    });
    expect(onSaved).toHaveBeenCalledWith({ id: 3, gradingFileName: '3_2.zip' });

    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    await user.type(screen.getByRole('textbox', { name: 'run.sh' }), '!');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(updateGraderFile).toHaveBeenLastCalledWith(3, expect.objectContaining({ version: '3_2.zip' }));
  });

  it('keeps the edit when saving fails', async () => {
    vi.mocked(updateGraderFile).mockResolvedValue(failed('Someone else changed it.'));
    openGrader();
    await user.click(await screen.findByTitle('run.sh'));
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const editor = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'run.sh' });
    await user.type(editor, '!');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Someone else changed it.')).toBeTruthy();
    expect(editor.value).toBe('one\ntwo!');
  });

  it('asks before closing or switching files with unsaved changes', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const onClose = vi.fn();
    openGrader({ onClose });
    await user.click(await screen.findByTitle('run.sh'));
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    await user.type(screen.getByRole('textbox', { name: 'run.sh' }), '!');
    await user.keyboard('{Escape}');
    await user.click(screen.getByTitle('tests/a.py'));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(onClose).not.toHaveBeenCalled();
    expect(getGraderFile).toHaveBeenCalledTimes(1);
    confirm.mockReturnValue(true);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    confirm.mockRestore();
  });

  it.each([
    ['a file that is not plain text', true, { editable: false }],
    ['someone who may only look', false, {}],
  ])('has no Edit button for %s', async (_, canEdit, more) => {
    vi.mocked(getGraderFile).mockResolvedValue(ok(file('run.sh', 'shown', more)));
    openGrader({ canEdit });
    await user.click(await screen.findByTitle('run.sh'));
    expect(await screen.findByText('shown')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  });
});
