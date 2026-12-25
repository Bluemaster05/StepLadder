import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MailServerPanel } from './MailServerPanel';
import type { MailServerFormState, MailSettingsDto } from './types';

const settings: MailSettingsDto = {
  provider: 'SMTP',
  graphTenantId: '',
  graphClientId: '',
  graphClientSecretSet: false,
  graphClientSecretUnreadable: false,
  host: 'smtp.example.edu',
  port: 587,
  secure: false,
  username: '',
  passwordSet: false,
  passwordUnreadable: false,
  fromAddress: 'StepLadder <labs@example.edu>',
  timeZone: '',
  serverTimeZone: 'UTC',
  appUrl: 'https://labs.example.edu',
  updatedAt: '2026-12-24T00:00:00.000Z',
};

const form = (overrides: Partial<MailServerFormState> = {}): MailServerFormState => ({
  provider: 'SMTP',
  setProvider: vi.fn(),
  graphTenantId: '',
  setGraphTenantId: vi.fn(),
  graphClientId: '',
  setGraphClientId: vi.fn(),
  graphClientSecret: '',
  setGraphClientSecret: vi.fn(),
  graphClientSecretSet: false,
  graphClientSecretUnreadable: false,
  host: '',
  setHost: vi.fn(),
  port: '587',
  setPort: vi.fn(),
  secure: false,
  setSecure: vi.fn(),
  username: '',
  setUsername: vi.fn(),
  password: '',
  setPassword: vi.fn(),
  passwordSet: false,
  passwordUnreadable: false,
  removePassword: false,
  setRemovePassword: vi.fn(),
  fromAddress: '',
  setFromAddress: vi.fn(),
  timeZone: '',
  setTimeZone: vi.fn(),
  serverTimeZone: 'UTC',
  saving: false,
  saveError: null,
  onSave: vi.fn(),
  ...overrides,
});

describe('MailServerPanel', () => {
  it('shows only the fields of the chosen way to send', () => {
    const smtp = form();
    const { rerender } = render(<MailServerPanel settings={settings} form={smtp} />);
    expect(screen.getByLabelText('SMTP host')).toBeTruthy();
    expect(screen.queryByLabelText('Client ID')).toBeNull();

    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'MICROSOFT_GRAPH' } });
    expect(smtp.setProvider).toHaveBeenCalledWith('MICROSOFT_GRAPH');

    rerender(<MailServerPanel settings={settings} form={form({ provider: 'MICROSOFT_GRAPH' })} />);
    expect(screen.queryByLabelText('SMTP host')).toBeNull();
    expect(screen.getByLabelText('Client ID')).toBeTruthy();
  });

  it('counts Microsoft Graph as sending, without an SMTP host', () => {
    render(
      <MailServerPanel
        settings={{ ...settings, provider: 'MICROSOFT_GRAPH', host: '' }}
        form={form({ provider: 'MICROSOFT_GRAPH' })}
      />,
    );
    expect(screen.getByText('StepLadder <labs@example.edu>')).toBeTruthy();
  });
});
