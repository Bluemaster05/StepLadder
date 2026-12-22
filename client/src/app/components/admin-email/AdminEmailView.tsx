'use client';

import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { MailServerPanel } from './MailServerPanel';
import { TestEmailPanel } from './TestEmailPanel';
import { EmailGallery } from './EmailGallery';
import type {
  EmailTemplatePreviewDto,
  MailServerFormState,
  MailSettingsDto,
  TestEmailState,
} from './types';

export interface AdminEmailViewProps {
  loading: boolean;
  loadError: string | null;
  settings: MailSettingsDto | null;
  form: MailServerFormState;
  test: TestEmailState;
  templates: EmailTemplatePreviewDto[];
}

/** The platform admin Email page. */
export function AdminEmailView({ loading, loadError, settings, form, test, templates }: AdminEmailViewProps) {
  return (
    <div className={configStyles.container}>
      <div className={configStyles.titleWrapper}>
        <div className={configStyles.titleRow}>
          <h1 className={configStyles.title}>Email</h1>
          <div className={configStyles.titleLine} aria-hidden="true" />
        </div>
        <p className={configStyles.subtitle}>
          The mail server StepLadder sends through, and every email it sends.
        </p>
      </div>

      {loadError && (
        <div className={`${configStyles.callout} ${configStyles.calloutWarning}`} role="alert">
          {loadError}
        </div>
      )}

      {loading ? (
        <div className={configStyles.emptyState}>Loading...</div>
      ) : (
        <>
          {settings && <MailServerPanel settings={settings} form={form} />}
          {settings && <TestEmailPanel test={test} />}
          {templates.length > 0 && <EmailGallery templates={templates} />}
        </>
      )}
    </div>
  );
}
