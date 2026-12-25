'use client';

import { FieldPanelSkeleton } from '@/app/components/grader-configs/ConfigSkeletons';
import { SkeletonRegion } from '@/app/components/skeleton';
import { LoadError } from '@/app/components/load-error';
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
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  settings: MailSettingsDto | null;
  form: MailServerFormState;
  test: TestEmailState;
  templates: EmailTemplatePreviewDto[];
}

/** The platform admin Email page. */
export function AdminEmailView({ loading, loadError, onRetry, settings, form, test, templates }: AdminEmailViewProps) {
  return (
    <div className={configStyles.container}>
      <div className={configStyles.titleWrapper}>
        <div className={configStyles.titleRow}>
          <h1 className={configStyles.title}>Email</h1>
          <div className={configStyles.titleLine} aria-hidden="true" />
        </div>
      </div>

      {loadError && (
        <LoadError message={loadError} onRetry={onRetry} />
      )}

      {loading ? (
        <SkeletonRegion label="Loading...">
          <FieldPanelSkeleton fields={12} columns={2} />
          <FieldPanelSkeleton fields={2} columns={2} />
          <FieldPanelSkeleton fields={6} columns={2} />
        </SkeletonRegion>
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
