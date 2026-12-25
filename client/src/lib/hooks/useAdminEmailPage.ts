'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getEmailTemplates,
  getMailSettings,
  sendTestEmail,
  updateMailSettings,
  type EmailTemplatePreviewDto,
  type MailSettingsDto,
} from '@/lib/api/admin-email.api';
import { getProfile } from '@/lib/api/auth.api';
import type {
  MailServerFormState,
  TestEmailState,
} from '@/app/components/admin-email/types';
import { notifySuccess } from '@/lib/notifications';

/**
 * The platform admin Email page: the mail server form, the test send, and the gallery of
 * every email the app sends.
 */
export function useAdminEmailPage() {
  const [settings, setSettings] = useState<MailSettingsDto | null>(null);
  const [templates, setTemplates] = useState<EmailTemplatePreviewDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Mail server form: a copy of the saved settings until Save
  const [provider, setProvider] = useState<MailSettingsDto['provider']>('SMTP');
  const [graphTenantId, setGraphTenantId] = useState('');
  const [graphClientId, setGraphClientId] = useState('');
  const [graphClientSecret, setGraphClientSecret] = useState('');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('587');
  const [secure, setSecure] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [removePassword, setRemovePassword] = useState(false);
  const [fromAddress, setFromAddress] = useState('');
  const [timeZone, setTimeZone] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Changing it loads the page again
  const [reloadKey, setReloadKey] = useState(0);

  const [testTo, setTestTo] = useState('');
  const [testSending, setTestSending] = useState(false);
  const [testResult, setTestResult] = useState<TestEmailState['result']>(null);

  const fillForm = useCallback((saved: MailSettingsDto) => {
    setSettings(saved);
    setProvider(saved.provider);
    setGraphTenantId(saved.graphTenantId);
    setGraphClientId(saved.graphClientId);
    setGraphClientSecret('');
    setHost(saved.host);
    setPort(String(saved.port));
    setSecure(saved.secure);
    setUsername(saved.username);
    setPassword('');
    setRemovePassword(false);
    setFromAddress(saved.fromAddress);
    setTimeZone(saved.timeZone);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getMailSettings(), getEmailTemplates(), getProfile()]).then(
      ([settingsRes, templatesRes, profileRes]) => {
        if (cancelled) return;
        if (settingsRes.success && settingsRes.data) fillForm(settingsRes.data);
        if (templatesRes.success && templatesRes.data) setTemplates(templatesRes.data);
        // A test goes to the admin's own inbox unless they type another address
        if (profileRes.success && profileRes.data) setTestTo(profileRes.data.email);
        const failed = [settingsRes, templatesRes].find((r) => !r.success);
        setLoadError(failed ? (failed.error?.message ?? 'Could not load the Email page') : null);
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [fillForm, reloadKey]);

  const onRetry = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  }, []);

  const onSave = useCallback(async () => {
    setSaving(true);
    setSaveError(null);
    const res = await updateMailSettings({
      provider,
      graphTenantId: graphTenantId.trim(),
      graphClientId: graphClientId.trim(),
      ...(graphClientSecret.trim() ? { graphClientSecret: graphClientSecret.trim() } : {}),
      host: host.trim(),
      port: Number(port),
      secure,
      username: username.trim(),
      fromAddress: fromAddress.trim(),
      timeZone: timeZone.trim(),
      // Left out keeps the saved one; empty removes it
      ...(removePassword ? { password: '' } : password ? { password } : {}),
    });
    setSaving(false);
    if (res.success && res.data) {
      fillForm(res.data);
      notifySuccess(
        res.data.host || res.data.provider === 'MICROSOFT_GRAPH'
          ? 'Settings saved.'
          : 'Settings saved. Without a mail server, emails are logged only.',
      );
      // Times in the previews follow the time zone
      const templatesRes = await getEmailTemplates();
      if (templatesRes.success && templatesRes.data) setTemplates(templatesRes.data);
    } else {
      setSaveError(res.error?.message ?? 'Could not save the mail settings');
    }
  }, [
    provider,
    graphTenantId,
    graphClientId,
    graphClientSecret,
    host,
    port,
    secure,
    username,
    password,
    removePassword,
    fromAddress,
    timeZone,
    fillForm,
  ]);

  const onSendTest = useCallback(async () => {
    setTestSending(true);
    setTestResult(null);
    const res = await sendTestEmail(testTo.trim());
    setTestSending(false);
    setTestResult(
      res.success && res.data
        ? { ok: true, message: res.data.message }
        : { ok: false, message: res.error?.message ?? 'Could not send the test email' },
    );
  }, [testTo]);

  const form: MailServerFormState = {
    provider,
    setProvider,
    graphTenantId,
    setGraphTenantId,
    graphClientId,
    setGraphClientId,
    graphClientSecret,
    setGraphClientSecret,
    graphClientSecretSet: settings?.graphClientSecretSet ?? false,
    graphClientSecretUnreadable: settings?.graphClientSecretUnreadable ?? false,
    host,
    setHost,
    port,
    setPort,
    secure,
    setSecure,
    username,
    setUsername,
    password,
    setPassword,
    passwordSet: settings?.passwordSet ?? false,
    passwordUnreadable: settings?.passwordUnreadable ?? false,
    removePassword,
    setRemovePassword,
    fromAddress,
    setFromAddress,
    timeZone,
    setTimeZone,
    serverTimeZone: settings?.serverTimeZone ?? '',
    saving,
    saveError,
    onSave,
  };
  const test: TestEmailState = {
    to: testTo,
    setTo: setTestTo,
    sending: testSending,
    result: testResult,
    onSend: onSendTest,
  };

  return { loading, loadError, onRetry, settings, form, test, templates };
}
