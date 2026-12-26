import { useRevealClass } from "@/app/components/skeleton";
import { LadderSkeleton } from "./DashboardSkeletons";
import { AppLink } from "@/app/components/app-link";
import { formatTime, startOfDay } from "./types";
import styles from "./DashboardPanels.module.css";

export interface LadderEntry {
  id: number;
  title: string;
  detail: string;
  dueDate: string;
  href: string;
}

interface DashboardLadderProps {
  today: Date | null;
  loading: boolean;
  entries: LadderEntry[];
}

export function DashboardLadder({ today, loading, entries }: DashboardLadderProps) {
  const reveal = useRevealClass(loading && entries.length === 0);
  const todayStart = today ? startOfDay(today) : null;

  return (
    <section className={styles.railCard} aria-label="On the ladder">
      <h2 className={styles.railTitle}>On the ladder</h2>
      <p className={styles.railMeta}>Next 7 days</p>
      {loading && entries.length === 0 ? (
        <LadderSkeleton />
      ) : entries.length === 0 ? (
        <p className={styles.ladderEmpty}>Nothing due in the next 7 days</p>
      ) : (
        <div className={`${styles.ladderList} ${reveal}`}>
          {entries.map((entry) => {
            const due = new Date(entry.dueDate);
            const dueToday = startOfDay(due) === todayStart;
            return (
              <AppLink key={entry.id} href={entry.href} className={styles.ladderItem}>
                <span className={`${styles.ladderDate} ${dueToday ? styles.ladderDateToday : ""}`}>
                  <small>{due.toLocaleDateString("en-US", { month: "short" })}</small>
                  {due.getDate()}
                </span>
                <span className={styles.rowMain}>
                  <span className={styles.ladderTitle}>{entry.title}</span>
                  <span className={styles.rowSub}>{entry.detail}</span>
                  <span className={dueToday ? styles.ladderDueToday : styles.rowSub}>
                    {formatTime(due)}
                    {dueToday && " · Due today"}
                  </span>
                </span>
              </AppLink>
            );
          })}
        </div>
      )}
    </section>
  );
}
