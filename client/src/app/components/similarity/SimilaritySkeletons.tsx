import {
  Skeleton,
  SkeletonRegion,
  skeletonLineWidth,
  skeletonOrder,
  skeletonRows,
} from '@/app/components/skeleton';
import styles from './Similarity.module.css';

/** Groups of similar submissions, each with the two students it usually has. */
export function SimilarityGroupSkeletons() {
  return (
    <SkeletonRegion label="Loading...">
      <div className={styles.groups}>
        {skeletonRows(3).map((row) => (
          <div key={row} className={styles.card} style={skeletonOrder(row)}>
            <div className={styles.cardHead}>
              <div className={styles.cardTitleBlock}>
                <p className={styles.cardTitle}>
                  <Skeleton width="20ch" />
                </p>
                <p className={styles.cardMeta}>
                  <Skeleton width="26ch" />
                </p>
              </div>
              <span className={styles.score}>
                <Skeleton width="4ch" />
              </span>
            </div>
            <div className={styles.members}>
              {skeletonRows(2).map((member) => (
                <div key={member} className={styles.member}>
                  <Skeleton variant="circle" width="32px" />
                  <span className={styles.memberText}>
                    <span className={styles.memberName}>
                      <Skeleton width={`${14 + ((row + member) % 3) * 3}ch`} />
                    </span>
                    <span className={styles.memberMeta}>
                      <Skeleton width="24ch" />
                    </span>
                  </span>
                </div>
              ))}
            </div>
            <div className={styles.cardActions}>
              {['82px', '82px', '88px'].map((width, index) => (
                <Skeleton key={index} variant="block" width={width} height="36px" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** Each step's last check. */
export function SimilarityStepSkeletons() {
  return (
    <SkeletonRegion label="Loading...">
      <div className={styles.stepList}>
        {skeletonRows(3).map((row) => (
          <div key={row} style={skeletonOrder(row)}>
            <p className={styles.stepName}>
              <Skeleton width={skeletonLineWidth(row)} />
            </p>
            <p className={styles.stepMeta}>
              <Skeleton width="80%" />
            </p>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** The code of both students, side by side. */
export function ComparePanesSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label}>
      <div className={styles.panes}>
        {skeletonRows(2).map((pane) => (
          <div key={pane} className={`${styles.code} ${styles.codeLoading}`}>
            {skeletonRows(14).map((line) => (
              <p key={line} style={skeletonOrder(line)}>
                <Skeleton width={skeletonLineWidth(line + pane)} />
              </p>
            ))}
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
