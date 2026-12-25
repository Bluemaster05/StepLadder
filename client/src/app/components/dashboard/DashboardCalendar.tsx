"use client";

import { useState } from "react";
import { AppLink } from "@/app/components/app-link";
import { HoverCard } from "@/app/components/tooltip";
import { formatTime, sortByDueDate, type CalendarDeadline } from "./types";
import styles from "./DashboardPanels.module.css";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

interface DashboardCalendarProps {
  today: Date;
  deadlines: CalendarDeadline[];
  legend: string;
}

function monthCells(month: Date): Date[] {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const leading = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cellCount = Math.ceil((leading + daysInMonth) / 7) * 7;
  return Array.from({ length: cellCount }, (_, index) => new Date(year, monthIndex, index + 1 - leading));
}

export function DashboardCalendar({ today, deadlines, legend }: DashboardCalendarProps) {
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const dueByDay = new Map<string, CalendarDeadline[]>();
  for (const deadline of sortByDueDate(deadlines)) {
    const key = new Date(deadline.dueDate).toDateString();
    dueByDay.set(key, [...(dueByDay.get(key) ?? []), deadline]);
  }

  function moveMonth(offset: number) {
    setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1));
  }

  return (
    <section className={styles.railCard} aria-label="Calendar">
      <div className={styles.cardHead}>
        <h2 className={styles.railTitle}>Calendar</h2>
        <button
          type="button"
          className={styles.todayButton}
          onClick={() => setMonth(new Date(today.getFullYear(), today.getMonth(), 1))}
        >
          Today
        </button>
      </div>
      <div className={styles.cardHead}>
        <p className={styles.monthLabel}>
          {month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
        </p>
        <div className={styles.monthNav}>
          <button type="button" aria-label="Previous month" onClick={() => moveMonth(-1)}>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <button type="button" aria-label="Next month" onClick={() => moveMonth(1)}>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
      </div>

      <div className={styles.calendarGrid}>
        {WEEKDAYS.map((weekday, index) => (
          <span key={index} className={styles.weekday}>
            {weekday}
          </span>
        ))}
        {monthCells(month).map((day) => {
          const key = day.toDateString();
          const isToday = key === today.toDateString();
          const due = dueByDay.get(key);
          const classes = [
            styles.day,
            day.getMonth() !== month.getMonth() ? styles.dayOutside : "",
            due ? styles.dayDue : "",
            isToday ? styles.dayToday : "",
          ].join(" ");
          if (!due) {
            return (
              <span key={key} className={classes}>
                {day.getDate()}
              </span>
            );
          }
          const dateLabel = day.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
          return (
            <HoverCard
              key={key}
              label={`Due ${dateLabel}`}
              triggerLabel={`${dateLabel}, ${due.length} due`}
              triggerClassName={classes}
              trigger={
                <>
                  {day.getDate()}
                  <i className={styles.dayDot} aria-hidden="true" />
                </>
              }
            >
              <p className={styles.dueCardDate}>{dateLabel}</p>
              {/* Scrolls when a day has many; a day's deadlines are few enough to load together */}
              <ul className={styles.dueCardList}>
                {due.map((deadline) => (
                  <li key={deadline.id}>
                    <AppLink href={deadline.href} className={styles.dueCardLink}>
                      {deadline.title}
                    </AppLink>
                    <span className={styles.rowSub}>
                      {[deadline.courseTitle, formatTime(new Date(deadline.dueDate))].filter(Boolean).join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            </HoverCard>
          );
        })}
      </div>

      <p className={styles.legend}>
        <i className={styles.legendDot} aria-hidden="true" />
        {legend}
      </p>
    </section>
  );
}
