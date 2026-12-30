import configStyles from "@/app/components/grader-configs/grader-configs.module.css";
import { Skeleton, skeletonLineWidth, skeletonOrder, skeletonRows } from "@/app/components/skeleton";
import type { NotificationChannel, NotificationSettingsState } from "./types";
import styles from "./settings.module.css";

const CHANNELS: { channel: NotificationChannel; label: string }[] = [
  { channel: "inApp", label: "In app" },
  { channel: "email", label: "Email" },
];

function ChannelHeadings() {
  return (
    <div className={styles.channelHeadings} aria-hidden="true">
      {CHANNELS.map(({ channel, label }) => (
        <span key={channel}>{label}</span>
      ))}
    </div>
  );
}

export interface NotificationSettingsProps {
  notifications: NotificationSettingsState;
  emailVerified: boolean;
}

/** Which notifications the user gets, in the app and by email. */
export function NotificationSettings({ notifications, emailVerified }: NotificationSettingsProps) {
  const { preferences, saving, onToggle } = notifications;
  return (
    <section className={`${configStyles.panel} ${configStyles.section}`} aria-labelledby="notifications-title">
      <h2 id="notifications-title" className={configStyles.sectionTitle}>
        Notifications
      </h2>
      {!emailVerified && (
        <p className={configStyles.notice}>Verify your email address to receive email notifications.</p>
      )}
      {preferences.length === 0 ? (
        <p className={configStyles.notice}>No notification settings available for this account.</p>
      ) : (
        <>
          <ChannelHeadings />
          <ul className={styles.toggleList}>
            {preferences.map((pref) => {
              const id = `notify-${pref.type}`;
              const values = { inApp: pref.inAppEnabled, email: pref.emailEnabled };
              return (
                <li key={pref.type} className={styles.toggleRow}>
                  <div className={styles.toggleText}>
                    <span id={id} className={styles.toggleLabel}>
                      {pref.label}
                    </span>
                    <span id={`${id}-description`} className={styles.toggleDescription}>
                      {pref.description}
                    </span>
                  </div>
                  {CHANNELS.map(({ channel, label }) => {
                    const value = values[channel];
                    return (
                      <span key={channel} className={styles.toggleCell}>
                        {/* Some are never emailed */}
                        {value !== null && (
                          <input
                            type="checkbox"
                            role="switch"
                            className={styles.switch}
                            checked={value}
                            disabled={saving?.type === pref.type && saving.channel === channel}
                            onChange={(e) => onToggle(pref.type, channel, e.target.checked)}
                            aria-label={`${pref.label}: ${label}`}
                            aria-describedby={`${id}-description`}
                          />
                        )}
                      </span>
                    );
                  })}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

export function NotificationSettingsSkeleton() {
  return (
    <div className={`${configStyles.panel} ${configStyles.section}`}>
      <p className={configStyles.sectionTitle}>Notifications</p>
      <ChannelHeadings />
      <div className={styles.toggleList}>
        {skeletonRows(5).map((row) => (
          <div key={row} className={styles.toggleRow} style={skeletonOrder(row)}>
            <div className={styles.toggleText}>
              <span className={styles.toggleLabel}>
                <Skeleton width="18ch" />
              </span>
              <span className={styles.toggleDescription}>
                <Skeleton width={skeletonLineWidth(row)} />
              </span>
            </div>
            {CHANNELS.map(({ channel }) => (
              <span key={channel} className={styles.toggleCell}>
                <Skeleton variant="pill" width="36px" height="20px" />
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
