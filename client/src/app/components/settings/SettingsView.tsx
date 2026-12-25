"use client";

import { FieldPanelSkeleton } from "@/app/components/grader-configs/ConfigSkeletons";
import { Skeleton, SkeletonRegion, skeletonOrder, skeletonRows } from "@/app/components/skeleton";
import { LoadError } from '@/app/components/load-error';
import pageWidth from "@/app/components/page-width/page-width.module.css";
import configStyles from "@/app/components/grader-configs/grader-configs.module.css";
import { ACCENT_COLORS, type AccentColor } from "@/lib/accentColors";
import { ChangePasswordForm } from "./ChangePasswordForm";
import type {
  ChangeEmailFormState,
  ChangePasswordFormState,
  NotificationSettingsState,
  ResendVerificationState,
  SettingsAccount,
} from "./types";
import styles from "./settings.module.css";

export interface SettingsViewProps {
  loading: boolean;
  loadError: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  account: SettingsAccount | null;
  resend: ResendVerificationState;
  changeEmail: ChangeEmailFormState;
  changePassword: ChangePasswordFormState;
  notifications: NotificationSettingsState;
  accent: AccentColor;
  onAccentChange: (color: AccentColor) => void;
  onEditName: () => void;
}

/** The signed-in user's settings: their account, accent color and which emails they get. */
export function SettingsView({
  loading,
  loadError,
  onRetry,
  account,
  resend,
  changeEmail,
  changePassword,
  notifications,
  accent,
  onAccentChange,
  onEditName,
}: SettingsViewProps) {
  return (
    <div className={`${configStyles.container} ${pageWidth.narrow}`}>
      <div className={configStyles.titleWrapper}>
        <div className={configStyles.titleRow}>
          <h1 className={configStyles.title}>Settings</h1>
          <div className={configStyles.titleLine} aria-hidden="true" />
        </div>
      </div>

      {loadError && (
        <LoadError message={loadError} onRetry={onRetry} />
      )}

      {loading ? (
        <SkeletonRegion label="Loading settings...">
          <div className={`${configStyles.panel} ${configStyles.section}`}>
            <p className={configStyles.sectionTitle}>Account</p>
            <dl className={styles.facts}>
              {["Name", "Email"].map((label, row) => (
                <div key={label} className={styles.fact} style={skeletonOrder(row)}>
                  <dt className={styles.factLabel}>{label}</dt>
                  <dd className={styles.factValue}>
                    <Skeleton width={row === 0 ? "14ch" : "24ch"} />
                    <Skeleton variant="block" width={row === 0 ? "108px" : "68px"} height={row === 0 ? "36px" : "24px"} />
                  </dd>
                </div>
              ))}
            </dl>
            {skeletonRows(2).map((form) => (
              <div key={form} style={skeletonOrder(form + 2)}>
                <p className={styles.subheading}>
                  <Skeleton width="15ch" />
                </p>
                <Skeleton variant="block" width="100%" height="58px" />
              </div>
            ))}
          </div>
          <FieldPanelSkeleton fields={2} />
          <FieldPanelSkeleton fields={4} />
        </SkeletonRegion>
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
                  className={styles.accountForm}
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
                      maxLength={128}
                      required
                    />
                  </label>
                  <button
                    type="submit"
                    className={`${configStyles.button} ${configStyles.buttonPrimary}`}
                    disabled={changeEmail.submitting}
                  >
                    {changeEmail.submitting ? "Sending..." : "Send confirmation link"}
                  </button>
                </form>
              )}
              {changeEmail.error && (
                <p className={styles.error} role="alert">
                  {changeEmail.error}
                </p>
              )}

              <ChangePasswordForm form={changePassword} />
            </section>

            <section className={`${configStyles.panel} ${configStyles.section}`} aria-labelledby="appearance-title">
              <h2 id="appearance-title" className={configStyles.sectionTitle}>
                Appearance
              </h2>
              <fieldset className={styles.colors} aria-describedby="accent-color-note">
                <legend className={styles.colorsLegend}>Accent color</legend>
                {ACCENT_COLORS.map((color) => (
                  <label key={color.id} className={styles.color}>
                    <input
                      type="radio"
                      name="accent-color"
                      className={styles.colorInput}
                      value={color.id}
                      checked={accent === color.id}
                      onChange={() => onAccentChange(color.id)}
                    />
                    <span className={styles.swatch} data-accent={color.id} aria-hidden="true" />
                    {color.label}
                  </label>
                ))}
              </fieldset>
              <p id="accent-color-note" className={styles.colorsNote}>
                Saved in this browser only.
              </p>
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
                  Verify your email address to enable notifications.
                </p>
              )}
              {notifications.preferences.length === 0 ? (
                <p className={configStyles.notice}>No notification settings available for this account.</p>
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
            </section>
          </>
        )
      )}
    </div>
  );
}
