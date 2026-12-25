import type { ReactNode } from "react";
import { AppLink } from "@/app/components/app-link";
import { InfoTip } from "@/app/components/tooltip";
import { ArrowUpRightIcon } from "../header/icons";
import styles from "./DashboardPanels.module.css";

export interface LinkedStatCardProps {
  href: string;
  label: string;
  /** What the number counts, behind an info button */
  info: string;
  value: ReactNode;
  sub?: ReactNode;
}

/**
 * A stat card that is a link and also explains its number. The link covers the whole card
 * from behind, since a button can't sit inside a link.
 */
export function LinkedStatCard({ href, label, info, value, sub }: LinkedStatCardProps) {
  return (
    <div className={`${styles.statCard} ${styles.statCardLinked}`}>
      <div className={styles.statTop}>
        <span className={styles.statLabel}>
          <AppLink href={href} className={styles.statCardLink}>
            {label}
          </AppLink>
          <InfoTip label={label}>{info}</InfoTip>
        </span>
        <span className={styles.statCardArrow}>
          <ArrowUpRightIcon size={14} />
        </span>
      </div>
      <p className={`${styles.statValue} ${styles.statValueAccent}`}>{value}</p>
      {sub && <p className={styles.statSub}>{sub}</p>}
    </div>
  );
}
