"use client";

import pageWidth from "@/app/components/page-width/page-width.module.css";
import configStyles from "@/app/components/grader-configs/grader-configs.module.css";
import type {
  ChangeEmailFormState,
  NotificationSettingsState,
  ResendVerificationState,
  SettingsAccount,
} from "./types";
import styles from "./settings.module.css";

export interface SettingsViewProps {
  loading: boolean;
  loadError: string | null;
  account: SettingsAccount | null;
  resend: ResendVerificationState;
  changeEmail: ChangeEmailFormState;
  notifications: NotificationSettingsState;
  onEditName: () => void;
}

/** The signed-in user's settings: their account and which emails they get. */
export function SettingsView({
  loading,
  loadError,
  account,
  resend,
  changeEmail,
  notifications,
  onEditName,
}: SettingsViewProps) {
  return (
    <div className={`${configStyles.container} ${pageWidth.narrow}`}>
      <div className={configStyles.titleWrapper}>
        <div className={configStyles.titleRow}>
          <h1 className={configStyles.title}>Settings</h1>
          <div className={configStyles.titleLine} aria-hidden="true" />
        </div>
        <p className={configStyles.subtitle}>Your account, and which emails StepLadder sends you.</p>
      </div>

      {loadError && (
        <div className={`${configStyles.callout} ${configStyles.calloutWarning}`} role="alert">
          {loadError}
        </div>
      )}

      {loading ? (
        <div className={configStyles.emptyState}>Loading settings...</div>
      ) : (
        account && (
          <>
            <section className={`${configStyles.panel} ${configStyles.section}`} aria-labelledby="account-title">
              <h2 id="account-title" className={configStyles.sectionTitle}>
                Account
              </h2>
              <dl className={styles.facts}>
                <div className={styles.fact}>
                  <dt className={styles.factLabel}>Name</dt>
                  <dd className={styles.factValue}>
                    {account.name}
                    <button type="button" className={configStyles.button} onClick={onEditName}>
                      Change name
                    </button>
                  </dd>
                </div>
                <div className={styles.fact}>
                  <dt className={styles.factLabel}>Email</dt>
                  <dd className={styles.factValue}>
                    {account.email}
                    <span className={`${configStyles.tag} ${account.emailVerified ? "" : configStyles.tagWarning}`}>
                      {account.emailVerified ? "Verified" : "Not verified"}
                    </span>
                    {!account.emailVerified && (
                      <button
                        type="button"
                        className={configStyles.button}
                        onClick={resend.onResend}
                        disabled={resend.sending}
                      >
                        {resend.sending ? "Sending..." : "Resend link"}
                      </button>
                    )}
                  </dd>
                </div>
              </dl>
              {resend.message && (
                <p className={configStyles.notice} role="status">
                  {resend.message}
                </p>
              )}

              <h3 className={styles.subheading}>Change email</h3>
              {changeEmail.sentMessage ? (
                <p className={configStyles.notice} role="status">
                  {changeEmail.sentMessage}
                </p>
              ) : (
                <form
                  className={styles.emailForm}
                  onSubmit={(e) => {
                    e.preventDefault();
                    changeEmail.onSubmit();
                  }}
                >
                  <label className={configStyles.field}>
                    <span className={configStyles.label}>New email</span>
                    <input
                      type="email"
                      className={configStyles.input}
                      value={changeEmail.newEmail}
                      onChange={(e) => changeEmail.setNewEmail(e.target.value)}
                      autoComplete="email"
                      maxLength={255}
                      required
                    />
                  </label>
                  <label className={configStyles.field}>
                    <span className={configStyles.label}>Current password</span>
                    <input
                      type="password"
                      className={configStyles.input}
                      value={changeEmail.password}
                      onChange={(e) => changeEmail.setPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                  </label>
                  <button
                    type="submit"
                    className={`${configStyles.button} ${configStyles.buttonPrimary}`}
                    disabled={changeEmail.submitting}
                  >
                    {changeEmail.submitting ? "Sending..." : "Send confirm link"}
                  </button>
                </form>
              )}
              {changeEmail.error && (
                <p className={configStyles.hint} role="alert">
                  {changeEmail.error}
                </p>
              )}
            </section>

            <section
              className={`${configStyles.panel} ${configStyles.section}`}
              aria-labelledby="notifications-title"
            >
              <h2 id="notifications-title" className={configStyles.sectionTitle}>
                Email notifications
              </h2>
              {!account.emailVerified && (
                <p className={configStyles.notice}>
                  Notification emails start once you verify your email.
                </p>
              )}
              {notifications.preferences.length === 0 ? (
                <p className={configStyles.notice}>There are no notification emails for your account.</p>
              ) : (
                <ul className={styles.toggleList}>
                  {notifications.preferences.map((pref) => {
                    const id = `notify-${pref.type}`;
                    return (
                      <li key={pref.type} className={styles.toggleRow}>
                        <input
                          id={id}
                          type="checkbox"
                          role="switch"
                          className={styles.switch}
                          checked={pref.enabled}
                          disabled={notifications.savingType === pref.type}
                          onChange={(e) => notifications.onToggle(pref.type, e.target.checked)}
                          aria-describedby={`${id}-description`}
                        />
                        <label htmlFor={id} className={styles.toggleText}>
                          <span className={styles.toggleLabel}>{pref.label}</span>
                          <span id={`${id}-description`} className={styles.toggleDescription}>
                            {pref.description}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
              {notifications.error && (
                <p className={configStyles.hint} role="alert">
                  {notifications.error}
                </p>
              )}
            </section>
          </>
        )
      )}
    </div>
  );
}
