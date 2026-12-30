'use client';

import { AppLink } from '@/app/components/app-link';
import adminEmailStyles from '@/app/components/admin-email/admin-email.module.css';
import { ConfigCardSkeletons } from '@/app/components/grader-configs/ConfigSkeletons';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { LoadError } from '@/app/components/load-error';
import styles from './sign-up-domains.module.css';
import type { SignUpSettingsDto } from '@/lib/api/sign-up-domains.api';

export interface SignUpDomainsViewProps {
  /** Null until they load */
  settings: SignUpSettingsDto | null;
  loadError: string | null;
  onRetry: () => void;
  domain: string;
  setDomain: (value: string) => void;
  adding: boolean;
  addError: string | null;
  onAdd: () => void;
  removingId: number | null;
  onRemove: (id: number) => void;
}

/** The email domains people may sign up with, for platform admins. */
export function SignUpDomainsView({
  settings,
  loadError,
  onRetry,
  domain,
  setDomain,
  adding,
  addError,
  onAdd,
  removingId,
  onRemove,
}: SignUpDomainsViewProps) {
  return (
    <div className={configStyles.container}>
      <div className={configStyles.titleWrapper}>
        <div className={configStyles.titleRow}>
          <h1 className={configStyles.title}>Sign-up domains</h1>
          <div className={configStyles.titleLine} aria-hidden="true" />
        </div>
      </div>

      <section className={`${configStyles.panel} ${configStyles.section}`}>
        <form
          className={adminEmailStyles.testForm}
          onSubmit={(e) => {
            e.preventDefault();
            onAdd();
          }}
        >
          <label className={configStyles.field}>
            <span className={configStyles.label}>Email domain</span>
            <input
              className={configStyles.input}
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="example.edu"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              maxLength={255}
              required
            />
          </label>
          <button type="submit" className={`${configStyles.button} ${configStyles.buttonPrimary}`} disabled={adding}>
            {adding ? 'Adding...' : 'Add domain'}
          </button>
        </form>
        <p className={configStyles.hint}>Subdomains must be added separately.</p>
        {addError && (
          <p className={`${adminEmailStyles.failure} ${styles.message}`} role="alert">
            {addError}
          </p>
        )}
      </section>

      {loadError ? (
        <LoadError message={loadError} onRetry={onRetry} />
      ) : !settings ? (
        <ConfigCardSkeletons label="Loading..." count={2} metaLines={0} buttons={['80px']} />
      ) : (
        <>
          {settings.domains.length === 0 ? (
            <div className={configStyles.emptyState}>
              {settings.enforced ? 'No domains allowed. New users cannot sign up.' : 'No domains added.'}
            </div>
          ) : (
            <div className={configStyles.configList}>
              {settings.domains.map((item) => (
                <div key={item.id} className={configStyles.configCard}>
                  <div className={configStyles.configText}>
                    <span className={configStyles.configName}>{item.domain}</span>
                  </div>
                  <div className={configStyles.configActions}>
                    <button
                      type="button"
                      className={`${configStyles.button} ${configStyles.buttonDanger}`}
                      onClick={() => onRemove(item.id)}
                      disabled={removingId === item.id}
                      aria-label={`Remove ${item.domain}`}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {!settings.enforced && (
            <p className={configStyles.notice}>Development mode: any email can sign up without verification.</p>
          )}
          {settings.enforced && !settings.mailConfigured && (
            <p className={`${adminEmailStyles.failure} ${styles.message}`}>
              New users cannot verify their email until a mail server is configured.{' '}
              <AppLink href="/teacher/email">Email settings</AppLink>
            </p>
          )}
        </>
      )}
    </div>
  );
}
