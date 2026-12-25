'use client';

import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import type { MailServerFormState, MailSettingsDto } from './types';
import styles from './admin-email.module.css';

export interface MailServerPanelProps {
  settings: MailSettingsDto;
  form: MailServerFormState;
}

/** Where email goes: the SMTP server or Microsoft 365, the From address and the time zone. */
export function MailServerPanel({ settings, form }: MailServerPanelProps) {
  const sendsWithGraph = settings.provider === 'MICROSOFT_GRAPH';
  const sending = sendsWithGraph || !!settings.host;
  // The choice in the form, which may not be saved yet
  const usesGraph = form.provider === 'MICROSOFT_GRAPH';

  return (
    <section className={`${configStyles.panel} ${configStyles.section}`} aria-labelledby="server-title">
      <h2 id="server-title" className={configStyles.sectionTitle}>
        Mail server
      </h2>
      <p className={styles.status}>
        <span className={`${styles.statusDot} ${sending ? styles.statusOn : ''}`} aria-hidden="true" />
        <span>
          {sending ? (
            <>
              Sending through{' '}
              <strong>
                {sendsWithGraph ? 'Microsoft 365' : `${settings.host}:${settings.port}`}
              </strong>{' '}
              as{' '}
              <strong>{settings.fromAddress}</strong>
            </>
          ) : (
            <>Not configured. Emails are logged to the server only.</>
          )}
        </span>
      </p>

      <form
        className={styles.serverForm}
        onSubmit={(e) => {
          e.preventDefault();
          form.onSave();
        }}
      >
        <label className={`${configStyles.field} ${styles.wide}`}>
          <span className={configStyles.label}>Provider</span>
          <select
            className={configStyles.select}
            value={form.provider}
            onChange={(e) =>
              form.setProvider(e.target.value === 'MICROSOFT_GRAPH' ? 'MICROSOFT_GRAPH' : 'SMTP')
            }
          >
            <option value="SMTP">SMTP</option>
            <option value="MICROSOFT_GRAPH">Microsoft 365 (Graph)</option>
          </select>
        </label>
        {usesGraph ? <GraphFields form={form} /> : <SmtpFields form={form} />}
        <label className={`${configStyles.field} ${styles.wide}`}>
          <span className={configStyles.label}>From</span>
          <input
            className={configStyles.input}
            value={form.fromAddress}
            onChange={(e) => form.setFromAddress(e.target.value)}
            placeholder="StepLadder <noreply@your-school.edu>"
            maxLength={255}
            required
          />
          <span className={configStyles.hint}>
            {usesGraph
              ? 'Must be a mailbox in your Microsoft 365 tenant.'
              : 'Must use a domain verified with your mail provider.'}
          </span>
        </label>
        <label className={configStyles.field}>
          <span className={configStyles.label}>Time zone</span>
          <input
            className={configStyles.input}
            value={form.timeZone}
            onChange={(e) => form.setTimeZone(e.target.value)}
            placeholder={form.serverTimeZone ? `${form.serverTimeZone} (server)` : 'America/New_York'}
            maxLength={64}
          />
          <span className={configStyles.hint}>For due dates shown in emails.</span>
        </label>
        <div className={configStyles.field}>
          <span className={configStyles.label}>Links point to</span>
          <span className={styles.readonly}>{settings.appUrl}</span>
          <span className={configStyles.hint}>Set by PUBLIC_APP_URL on the server.</span>
        </div>

        <div className={`${styles.formActions} ${styles.wide}`}>
          <button
            type="submit"
            className={`${configStyles.button} ${configStyles.buttonPrimary}`}
            disabled={form.saving}
          >
            {form.saving ? 'Saving...' : 'Save'}
          </button>
          {form.saveError && (
            <span className={styles.failure} role="alert">
              {form.saveError}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}

function SmtpFields({ form }: { form: MailServerFormState }) {
  return (
    <>
      <label className={`${configStyles.field} ${styles.wide}`}>
        <span className={configStyles.label}>SMTP host</span>
        <input
          className={configStyles.input}
          value={form.host}
          onChange={(e) => form.setHost(e.target.value)}
          placeholder="smtp.your-provider.com"
          maxLength={255}
        />
      </label>
      <label className={configStyles.field}>
        <span className={configStyles.label}>Port</span>
        <input
          className={configStyles.input}
          type="number"
          min={1}
          max={65535}
          value={form.port}
          onChange={(e) => form.setPort(e.target.value)}
          required
        />
      </label>
      <label className={configStyles.field}>
        <span className={configStyles.label}>Security</span>
        <select
          className={configStyles.select}
          value={form.secure ? 'tls' : 'starttls'}
          onChange={(e) => form.setSecure(e.target.value === 'tls')}
        >
          <option value="starttls">STARTTLS (587)</option>
          <option value="tls">TLS (465)</option>
        </select>
      </label>
      <label className={configStyles.field}>
        <span className={configStyles.label}>Username</span>
        <input
          className={configStyles.input}
          value={form.username}
          onChange={(e) => form.setUsername(e.target.value)}
          placeholder="None"
          autoComplete="off"
          maxLength={255}
        />
      </label>
      <div className={configStyles.field}>
        <label htmlFor="smtp-password" className={configStyles.label}>
          Password
        </label>
        <input
          id="smtp-password"
          className={configStyles.input}
          type="password"
          value={form.password}
          onChange={(e) => form.setPassword(e.target.value)}
          placeholder={form.passwordSet ? 'Leave blank to keep saved password' : 'None'}
          autoComplete="new-password"
          maxLength={1000}
          disabled={form.removePassword}
        />
        {form.passwordUnreadable && (
          <span className={configStyles.hint} role="alert">
            The saved password can&apos;t be read since the server&apos;s JWT_SECRET changed. Enter it again.
          </span>
        )}
        {form.passwordSet && (
          <label className={configStyles.checkboxOption}>
            <input
              type="checkbox"
              checked={form.removePassword}
              onChange={(e) => form.setRemovePassword(e.target.checked)}
            />
            Remove the saved password
          </label>
        )}
      </div>
    </>
  );
}

/** The app registration that sends through Microsoft Graph. */
function GraphFields({ form }: { form: MailServerFormState }) {
  return (
    <>
      <label className={configStyles.field}>
        <span className={configStyles.label}>Tenant ID or domain</span>
        <input
          className={configStyles.input}
          value={form.graphTenantId}
          onChange={(e) => form.setGraphTenantId(e.target.value)}
          placeholder="your-school.edu"
          autoComplete="off"
          maxLength={255}
          required
        />
      </label>
      <label className={configStyles.field}>
        <span className={configStyles.label}>Client ID</span>
        <input
          className={configStyles.input}
          value={form.graphClientId}
          onChange={(e) => form.setGraphClientId(e.target.value)}
          autoComplete="off"
          maxLength={255}
          required
        />
      </label>
      <label className={`${configStyles.field} ${styles.wide}`}>
        <span className={configStyles.label}>Client secret</span>
        <input
          className={configStyles.input}
          type="password"
          value={form.graphClientSecret}
          onChange={(e) => form.setGraphClientSecret(e.target.value)}
          placeholder={form.graphClientSecretSet ? 'Leave blank to keep saved secret' : ''}
          autoComplete="new-password"
          maxLength={1000}
          required={!form.graphClientSecretSet}
        />
        {form.graphClientSecretUnreadable ? (
          <span className={configStyles.hint} role="alert">
            The saved client secret can&apos;t be read since the server&apos;s JWT_SECRET changed. Enter it again.
          </span>
        ) : (
          <span className={configStyles.hint}>Requires the Mail.Send application permission.</span>
        )}
      </label>
    </>
  );
}
