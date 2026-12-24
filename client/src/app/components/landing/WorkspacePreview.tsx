import type { ReactNode } from "react";
import { ArrowUpRightIcon, StairMark } from "../header/icons";
import styles from "./WorkspacePreview.module.css";

function Glyph({ children, size = 16 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const TERMINAL = (
  <>
    <polyline points="4 17 10 11 4 5" />
    <line x1="12" y1="19" x2="20" y2="19" />
  </>
);
const CODE = (
  <>
    <polyline points="16 18 22 12 16 6" />
    <polyline points="8 6 2 12 8 18" />
  </>
);
const BRANCH = (
  <>
    <line x1="6" y1="3" x2="6" y2="15" />
    <circle cx="18" cy="6" r="3" />
    <circle cx="6" cy="18" r="3" />
    <path d="M18 9a9 9 0 0 1-9 9" />
  </>
);

const COURSES = [
  { code: "CS 101", title: "Intro to Python", teacher: "Dr. Maya Chen", icon: TERMINAL },
  { code: "CS 120", title: "Web foundations", teacher: "Prof. Alex Rivera", icon: CODE },
  { code: "CS 201", title: "Data structures", teacher: "Dr. Sam Patel", icon: BRANCH },
];

const ASSIGNMENTS = [
  { title: "Lab 9 · Loops & logic", course: "CS 101 · Intro to Python", status: "In progress", due: "Today", time: "11:59 PM" },
  { title: "Responsive portfolio", course: "CS 120 · Web foundations", status: "Not started", due: "Nov 5", time: "11:59 PM" },
  { title: "Lab 5 · Linked lists", course: "CS 201 · Data structures", status: "In progress", due: "Nov 6", time: "5:00 PM" },
  { title: "Lab 10 · Build a function", course: "CS 101 · Intro to Python", status: "Not started", due: "Nov 10", time: "11:59 PM" },
];

const HORIZON = [
  { day: "3", title: "Loops & logic", course: "CS 101 · Today", time: "11:59 PM · Due today" },
  { day: "5", title: "Responsive portfolio", course: "CS 120 · Thursday", time: "11:59 PM" },
  { day: "6", title: "Linked lists", course: "CS 201 · Friday", time: "5:00 PM" },
  { day: "10", title: "Build a function", course: "CS 101 · Tuesday", time: "11:59 PM" },
];

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const NOVEMBER_DAYS = Array.from({ length: 30 }, (_, index) => index + 1);
const NEXT_MONTH_DAYS = [1, 2, 3, 4, 5];
const TODAY = 3;
const DEADLINE_DAYS = [5, 6, 10];

function dayClass(day: number): string {
  if (day === TODAY) return `${styles.day} ${styles.dayToday}`;
  if (DEADLINE_DAYS.includes(day)) return `${styles.day} ${styles.dayDeadline}`;
  return styles.day;
}

export default function WorkspacePreview() {
  return (
    <div className={styles.frame} role="img" aria-label="Preview of a student's StepLadder workspace">
      <div className={styles.titlebar}>
        <span className={styles.dots}>
          <i />
          <i />
          <i />
        </span>
        <span className={styles.titlebarText}>stepladder / overview</span>
      </div>

      <div className={styles.body}>
        <aside className={styles.sidebar}>
          <div className={styles.brand}>
            <span className={styles.brandIcon}>
              <StairMark size={16} />
            </span>
            stepladder
          </div>
          <p className={styles.label}>Workspace</p>
          <p className={`${styles.navItem} ${styles.navItemActive}`}>
            <Glyph>
              <rect x="3" y="3" width="7" height="7" />
              <rect x="14" y="3" width="7" height="7" />
              <rect x="3" y="14" width="7" height="7" />
              <rect x="14" y="14" width="7" height="7" />
            </Glyph>
            Overview
          </p>
          <p className={styles.navItem}>
            <Glyph>
              <path d="M2 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H2z" />
              <path d="M22 4h-7a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h8z" />
            </Glyph>
            My courses
          </p>
          {COURSES.map((course) => (
            <div key={course.code} className={styles.subItem}>
              <strong>{course.title}</strong>
              <small>{course.code} · Fall 2026</small>
            </div>
          ))}
          <div className={styles.sidebarFoot}>
            <div className={styles.themeSwitch}>
              <span className={styles.themeLight}>Light</span>
              <span className={styles.themeDark}>Dark</span>
            </div>
            <div className={styles.user}>
              <span className={styles.avatar}>JL</span>
              <span className={styles.userName}>
                <strong>Jamie Lee</strong>
                <small>Student</small>
              </span>
            </div>
          </div>
        </aside>

        <div className={styles.content}>
          <p className={styles.crumb}>
            Workspace&nbsp;&nbsp;/&nbsp;&nbsp;<strong>Overview</strong>
          </p>

          <div className={styles.panes}>
            <div className={styles.main}>
              <div className={styles.welcome}>
                <p className={styles.label}>Tuesday, November 3, 2026</p>
                <p className={styles.welcomeTitle}>Overview</p>
                <p className={styles.welcomeLink}>Continue Lab 9 · Loops &amp; logic →</p>
              </div>

              <div className={styles.sectionRow}>
                <p className={styles.sectionTitle}>My courses</p>
                <span className={styles.countMeta}>3 enrolled</span>
              </div>
              <div className={styles.courses}>
                {COURSES.map((course) => (
                  <div key={course.code} className={styles.course}>
                    <div className={styles.courseTop}>
                      <span className={styles.courseCode}>
                        <Glyph>{course.icon}</Glyph>
                        {course.code}
                      </span>
                      <span className={styles.courseArrow}>
                        <ArrowUpRightIcon size={14} />
                      </span>
                    </div>
                    <strong>{course.title}</strong>
                    <small>{course.teacher}</small>
                  </div>
                ))}
              </div>

              <div className={styles.sectionRow}>
                <p className={styles.sectionTitle}>Upcoming assignments</p>
                <span className={styles.readLink}>View all →</span>
              </div>
              <div className={styles.table}>
                <div className={`${styles.row} ${styles.rowHead}`}>
                  <span>Assignment</span>
                  <span className={styles.statusCell}>Status</span>
                  <span>Due</span>
                </div>
                {ASSIGNMENTS.map((assignment) => (
                  <div key={assignment.title} className={styles.row}>
                    <span>
                      <strong>{assignment.title}</strong>
                      <small>{assignment.course}</small>
                    </span>
                    <span className={styles.statusCell}>
                      <span className={styles.statusTag}>{assignment.status}</span>
                    </span>
                    <span className={styles.dueCell}>
                      <strong>{assignment.due}</strong>
                      <small>{assignment.time}</small>
                    </span>
                  </div>
                ))}
              </div>

              <div className={styles.feedback}>
                <span className={styles.feedbackIcon}>
                  <Glyph>
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </Glyph>
                </span>
                <span className={styles.feedbackCopy}>
                  <strong>Feedback on Lab 8 · Lists &amp; dictionaries</strong>
                  <small>Dr. Maya Chen · “Clear helper decomposition on dictionary lookups” · Yesterday</small>
                </span>
                <span className={styles.readLink}>Read →</span>
              </div>
            </div>

            <div className={styles.rail}>
              <div className={styles.card}>
                <div className={styles.cardHead}>
                  <p className={styles.cardTitle}>Calendar</p>
                  <span className={styles.todayTag}>Today</span>
                </div>
                <div className={styles.cardHead}>
                  <p className={styles.monthLabel}>November 2026</p>
                  <span className={styles.calendarNav}>‹&nbsp;&nbsp;›</span>
                </div>
                <div className={styles.calendar}>
                  {WEEKDAYS.map((weekday, index) => (
                    <span key={index} className={styles.weekday}>
                      {weekday}
                    </span>
                  ))}
                  {NOVEMBER_DAYS.map((day) => (
                    <span key={day} className={dayClass(day)}>
                      {day}
                    </span>
                  ))}
                  {NEXT_MONTH_DAYS.map((day) => (
                    <span key={`next-${day}`} className={`${styles.day} ${styles.dayFaded}`}>
                      {day}
                    </span>
                  ))}
                </div>
                <p className={styles.legend}>Assignment due</p>
              </div>

              <div className={styles.card}>
                <p className={styles.cardTitle}>On the ladder</p>
                <p className={styles.cardMeta}>Next 7 days · 4 deadlines</p>
                {HORIZON.map((item) => (
                  <div key={item.day} className={styles.horizonItem}>
                    <span className={styles.horizonDate}>
                      <small>Nov</small>
                      {item.day}
                    </span>
                    <span>
                      <strong>{item.title}</strong>
                      <small>{item.course}</small>
                      <small>{item.time}</small>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
