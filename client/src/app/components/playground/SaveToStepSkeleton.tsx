import { Skeleton, SkeletonRegion, skeletonOrder } from '@/app/components/skeleton';
import modalStyles from '@/app/components/assignment/ConfirmPublishModal.module.css';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import styles from './playground.module.css';

function Field() {
  return (
    <div className={configStyles.field}>
      <span className={configStyles.label}>
        <Skeleton width="10ch" />
      </span>
      <Skeleton variant="block" width="100%" height="38px" />
    </div>
  );
}

/** The "Save config and grader to a step" form: where to save it, which config, and the buttons. */
export function SaveToStepSkeleton() {
  return (
    <SkeletonRegion label="Loading your courses and configs...">
      <div className={modalStyles.modalBody}>
        <p className={configStyles.hint}>
          <Skeleton width="92%" />
          <Skeleton width="30%" />
          </p>
        <div className={styles.saveToStepSection}>
          <Skeleton width="28ch" />
          <div className={styles.saveToStepPickers}>
            <Field />
            <Field />
          </div>
          <Field />
          <Skeleton width="60%" />
          <Skeleton width="84%" />
          <Skeleton width="48%" />
        </div>
        <div className={styles.saveToStepSection} style={skeletonOrder(2)}>
          <Skeleton width="30ch" />
          <Field />
          <Skeleton width="16ch" />
          <Skeleton width="16ch" />
        </div>
      </div>
      <div className={modalStyles.modalActions}>
        <Skeleton variant="block" width="88px" height="44px" />
        <Skeleton variant="block" width="122px" height="44px" />
      </div>
    </SkeletonRegion>
  );
}
