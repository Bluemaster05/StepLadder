import { LoadError } from '@/app/components/load-error';
import { Skeleton } from '@/app/components/skeleton';
import settingsStyles from '@/app/components/settings/settings.module.css';
import panelStyles from '../dashboard/DashboardPanels.module.css';
import type { CourseMuteState } from './types';
import styles from './CoursePage.module.css';

export interface CourseMutePanelProps {
  mute: CourseMuteState;
  /** Muting stops different notifications for students than for teachers and TAs */
  audience: 'student' | 'staff';
}

const NOTES = {
  student: 'Does not mute grades, feedback, or due date reminders.',
  staff: 'Omits this course from the grading summary and mutes autograder errors.',
};

/** The switch that mutes a course's notifications, in the app and by email. */
export function CourseMutePanel({ mute, audience }: CourseMutePanelProps) {
  const { muted, saving, loadError, onRetry, onToggle } = mute;
  return (
    <section className={panelStyles.railCard} aria-label="Notifications">
      <h2 className={panelStyles.railTitle}>Notifications</h2>
      {loadError ? (
        <LoadError bare message={loadError} onRetry={onRetry} />
      ) : (
        <div className={styles.muteRow}>
          <div className={settingsStyles.toggleText}>
            <label htmlFor="mute-course" className={settingsStyles.toggleLabel}>
              Mute this course
            </label>
            <span id="mute-course-note" className={settingsStyles.toggleDescription}>
              {NOTES[audience]}
            </span>
          </div>
          {muted === null ? (
            <Skeleton variant="pill" width="36px" height="20px" />
          ) : (
            <input
              id="mute-course"
              type="checkbox"
              role="switch"
              className={settingsStyles.switch}
              checked={muted}
              disabled={saving}
              onChange={(e) => onToggle(e.target.checked)}
              aria-describedby="mute-course-note"
            />
          )}
        </div>
      )}
    </section>
  );
}
