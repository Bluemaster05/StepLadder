"use client";

import { useState } from "react";
import type { StudentAssignment } from "./types";
import styles from "./StudentDashboard.module.css";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

interface StudentDashboardCalendarProps {
  today: Date;
  assignments: StudentAssignment[];
}

function monthCells(month: Date): Date[] {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const leading = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cellCount = Math.ceil((leading + daysInMonth) / 7) * 7;
  return Array.from({ length: cellCount }, (_, index) => new Date(year, monthIndex, index + 1 - leading));
}

export function StudentDashboardCalendar({ today, assignments }: StudentDashboardCalendarProps) {
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const dueDays = new Set(
    assignments.flatMap((assignment) =>
      assignment.dueDate ? [new Date(assignment.dueDate).toDateString()] : []
    )
  );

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
            ‹
          </button>
          <button type="button" aria-label="Next month" onClick={() => moveMonth(1)}>
            ›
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
          const isDue = dueDays.has(key);
          const classes = [
            styles.day,
            day.getMonth() !== month.getMonth() ? styles.dayOutside : "",
            isDue ? styles.dayDue : "",
            isToday ? styles.dayToday : "",
          ].join(" ");
          return (
            <span key={key} className={classes}>
              {day.getDate()}
              {isDue && <i className={styles.dayDot} aria-label="Assignment due" />}
            </span>
          );
        })}
      </div>

      <p className={styles.legend}>
        <i className={styles.legendDot} aria-hidden="true" />
        Assignment due
      </p>
    </section>
  );
}
