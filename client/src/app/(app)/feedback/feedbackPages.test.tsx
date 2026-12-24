import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getUserFeedbackStatus, listUserFeedback, sendUserFeedback } from '@/lib/api/user-feedback.api';
import { failed, ok } from '@/test/api';
import AdminFeedbackPage from '../admin/feedback/page';
import FeedbackLayout from './layout';
import SendFeedbackPage from './page';

const replace = vi.fn();
const router = { push: vi.fn(), replace };

vi.mock('@/lib/api/user-feedback.api');
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const sendButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Send feedback' });
const messageField = () => screen.getByRole<HTMLTextAreaElement>('textbox');

describe('FeedbackLayout', () => {
  it('shows the page when the server collects feedback', async () => {
    vi.mocked(getUserFeedbackStatus).mockResolvedValue(ok({ enabled: true }));
    render(<FeedbackLayout>the form</FeedbackLayout>);
    expect(await screen.findByText('the form')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('sends the visitor to not-found when it does not', async () => {
    vi.mocked(getUserFeedbackStatus).mockResolvedValue(ok({ enabled: false }));
    render(<FeedbackLayout>the form</FeedbackLayout>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/not-found'));
    expect(screen.queryByText('the form')).toBeNull();
  });
});

describe('SendFeedbackPage', () => {
  it('needs a type and a message, then sends them and starts over', async () => {
    vi.mocked(sendUserFeedback).mockResolvedValue(ok(true));
    render(<SendFeedbackPage />);

    expect(screen.getAllByRole('radio')).toHaveLength(4);
    await userEvent.type(messageField(), '  It broke  ');
    expect(sendButton().disabled).toBe(true);
    await userEvent.click(screen.getByRole('radio', { name: 'Bug report' }));
    await userEvent.click(sendButton());

    expect(sendUserFeedback).toHaveBeenCalledWith({ type: 'BUG_REPORT', message: 'It broke' });
    expect((await screen.findByRole('status')).textContent).toMatch(/was sent/);

    await userEvent.click(screen.getByRole('button', { name: 'Send another' }));
    expect(messageField().value).toBe('');
    expect(screen.queryByRole('radio', { checked: true })).toBeNull();
  });

  it('keeps what was typed when sending fails', async () => {
    vi.mocked(sendUserFeedback).mockResolvedValue(failed('Server said no'));
    render(<SendFeedbackPage />);
    await userEvent.click(screen.getByRole('radio', { name: 'Other' }));
    await userEvent.type(messageField(), 'Hello');
    await userEvent.click(sendButton());

    expect((await screen.findByRole('alert')).textContent).toBe('Server said no');
    expect(messageField().value).toBe('Hello');
    expect(sendButton().disabled).toBe(false);
  });
});

describe('AdminFeedbackPage', () => {
  beforeEach(() => {
    vi.mocked(listUserFeedback).mockResolvedValue(
      ok({
        items: [
          {
            id: 2,
            type: 'SUGGESTION',
            message: 'Bigger buttons',
            user: { id: 7, email: 'ada@example.com', firstName: 'Ada', lastName: 'Lovelace' },
            createdAt: '2026-12-23T12:00:00.000Z',
          },
          { id: 1, type: 'OTHER', message: 'Bye', user: null, createdAt: '2026-12-22T12:00:00.000Z' },
        ],
        page: 1,
        pageSize: 25,
        totalPages: 2,
        counts: { all: 30, BUG_REPORT: 0, FEATURE_REQUEST: 0, SUGGESTION: 29, OTHER: 1 },
      })
    );
  });

  it('shows what was sent and by whom', async () => {
    render(<AdminFeedbackPage />);
    expect(await screen.findByText('Bigger buttons')).toBeTruthy();
    expect(screen.getByText('Ada Lovelace')).toBeTruthy();
    expect(screen.getByText('Deleted account')).toBeTruthy();
  });

  it('goes back to the first page when the type changes', async () => {
    render(<AdminFeedbackPage />);
    await screen.findByText('Bigger buttons');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(listUserFeedback).toHaveBeenLastCalledWith({ type: undefined, page: 2, pageSize: 25 })
    );
    await userEvent.click(screen.getByRole('button', { name: 'Suggestions (29)' }));
    await waitFor(() =>
      expect(listUserFeedback).toHaveBeenLastCalledWith({ type: 'SUGGESTION', page: 1, pageSize: 25 })
    );
  });
});
