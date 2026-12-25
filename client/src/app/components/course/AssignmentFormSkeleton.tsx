import { Skeleton, SkeletonRegion, skeletonOrder } from '@/app/components/skeleton';
import styles from './CreateAssignmentModal.module.css';

/** The options of an assignment being edited; one without a description is a single line */
const OPTIONS = [
  { title: '18ch', description: '44ch' },
  { title: '16ch', description: '52ch' },
  { title: '21ch', description: null },
  { title: '16ch', description: '46ch' },
];

/** The form for editing an assignment: its name, dates, options and buttons. */
export function AssignmentFormSkeleton() {
  return (
    <SkeletonRegion label="Loading assignment details...">
      <div className={styles.form}>
        <div className={styles.titleBlock}>
          <div className={styles.titleRow}>
            <p className={styles.titleInput}>
              <Skeleton width="min(12ch, 100%)" />
            </p>
          </div>
          <p className={styles.charCount}>
            <Skeleton width="18ch" />
          </p>
        </div>

        <div className={styles.dueDateSection}>
          {['20ch', '24ch'].map((width, row) => (
            <div key={width} className={styles.dateSection} style={skeletonOrder(row + 1)}>
              <span className={styles.sectionLabel}>
                <Skeleton width="10ch" />
              </span>
              <div className={styles.dueDateControls}>
                <Skeleton variant="block" width="116px" height="34px" />
                <span className={styles.noDateText}>
                  <Skeleton width={width} />
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className={styles.optionsSection}>
          {OPTIONS.map(({ title, description }, row) => (
            <div key={row} className={styles.checkboxLabel} style={{ maxWidth: '100%', ...skeletonOrder(row + 3) }}>
              <Skeleton variant="block" width="17px" />
              <div className={styles.checkboxContent} style={{ minWidth: 0 }}>
                <span className={styles.checkboxTitle}>
                  <Skeleton width={title} />
                </span>
                {description && (
                  <span className={styles.checkboxDescription}>
                    <Skeleton width={description} />
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className={styles.modalActions}>
          <Skeleton variant="block" width="88px" height="44px" />
          <Skeleton variant="block" width="132px" height="44px" />
        </div>
      </div>
    </SkeletonRegion>
  );
}
