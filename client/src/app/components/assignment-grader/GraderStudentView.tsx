'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GraderStudentWorkDto } from '@/lib/api/grader-queue.api';
import { LoadError } from '@/app/components/load-error';
import { ShowMore } from '@/app/components/pager';
import { LoadingText } from '@/app/components/skeleton';
import { StudentHoverCard, type StudentCards } from '@/app/components/student-card';
import { TIPS, TipText } from '@/app/components/tooltip';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import { StepCardsSkeleton } from './GraderSkeletons';
import { GraderStepCard } from './GraderStepCard';
import { itemsOf, plural } from './graderDisplay';
import type { GraderWorkspaceProps } from './GraderWorkspace';
import { isSubmissionGraded, type GraderStudentPage } from './types';
import styles from './GraderWorkspace.module.css';

/** Assignments listed at first for a student with nothing to grade */
const FIRST_ASSIGNMENTS = 3;

interface SharedProps {
  student: GraderStudentPage;
  readOnly: boolean;
  similarity?: GraderWorkspaceProps['similarity'];
  onBrowseFiles?: BrowseSubmissionFiles;
}

export interface GraderStudentViewProps extends SharedProps {
  /** The list to go back to */
  backLabel: string;
  /** Tells courses with the same name apart; the course's own title otherwise */
  courseTitle?: string;
  studentCards?: StudentCards;
  notice: ReactNode;
}

/** One student's work: every step is a card that opens to the work, with its grade under it. */
export function GraderStudentView({
  student,
  backLabel,
  courseTitle,
  studentCards,
  notice,
  ...shared
}: GraderStudentViewProps) {
  const { work, position, focus } = student;
  const headRef = useRef<HTMLElement>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const studentKey = work && `${work.courseId}-${work.studentId}`;

  useEffect(() => {
    if (studentKey) window.scrollTo(0, 0);
  }, [studentKey]);

  // Brings the step to grade into view, and keeps keyboard focus with the work after a save
  useEffect(() => {
    const header = focus && cardsRef.current?.querySelector<HTMLElement>(`[data-step-id="${focus.stepId}"]`);
    if (!header) return;
    const { top } = header.getBoundingClientRect();
    const headBottom = headRef.current?.getBoundingClientRect().bottom ?? 0;
    if (top < headBottom || top > window.innerHeight / 2) header.scrollIntoView({ block: 'start' });
    if (document.activeElement === document.body) {
      header.querySelector<HTMLElement>('[role="button"]')?.focus({ preventScroll: true });
    }
  }, [focus]);

  const waiting = work ? itemsOf(work).filter((item) => !isSubmissionGraded(item.latest)).length : 0;

  return (
    <>
      <button type="button" className={styles.backLink} onClick={student.onClose}>
        <span aria-hidden="true">←</span> {backLabel}
      </button>

      <header ref={headRef} className={styles.studentHead}>
        <div className={styles.studentText}>
          <h1 className={styles.studentName}>
            <LoadingText loading={!work && !student.error} width="min(14ch, 60vw)">
              {work && studentCards && !work.isStaff ? (
                <StudentHoverCard
                  courseId={work.courseId}
                  studentId={work.studentId}
                  name={work.studentName}
                  email={work.studentEmail}
                  courseTitle={courseTitle ?? work.courseTitle}
                  cards={studentCards}
                />
              ) : (
                work?.studentName
              )}
            </LoadingText>
            {work?.isStaff && (
              <TipText tip={TIPS.staffSubmission} className={styles.staffTag}>
                staff
              </TipText>
            )}
          </h1>
          <p className={styles.studentMeta}>
            <LoadingText loading={!work && !student.error} width="24ch">
              {work && `${courseTitle ?? work.courseTitle} · ${waiting > 0 ? `${waiting} to grade` : 'Nothing to grade'}`}
            </LoadingText>
          </p>
        </div>
        <div className={styles.studentNav}>
          {position && <span className={styles.position}>{position}</span>}
          <button
            type="button"
            className={styles.navButton}
            onClick={() => student.onPrevious?.()}
            disabled={!student.onPrevious}
            aria-label="Previous"
          >
            ‹
          </button>
          <button
            type="button"
            className={styles.navButton}
            onClick={() => student.onNext?.()}
            disabled={!student.onNext}
            aria-label="Next"
          >
            ›
          </button>
        </div>
      </header>

      {notice}

      {student.error ? (
        <LoadError message={student.error} onRetry={student.onRetry} />
      ) : work ? (
        <div ref={cardsRef}>
          <Assignments key={studentKey} work={work} student={student} {...shared} />
        </div>
      ) : (
        <StepCardsSkeleton />
      )}
    </>
  );
}

function Assignments({ work, student, ...shared }: SharedProps & { work: GraderStudentWorkDto }) {
  const { assignments } = work;
  const [showAll, setShowAll] = useState(false);
  // Chosen on arrival, so an assignment stays in place once its last step is graded
  const [firstIds] = useState(() => {
    const toGrade = assignments.filter(({ steps }) =>
      steps.some(({ stepId, item }) => (item && !isSubmissionGraded(item.latest)) || student.expandedStepIds.has(stepId))
    );
    const first = toGrade.length > 0 ? toGrade : assignments.slice(0, FIRST_ASSIGNMENTS);
    return new Set(first.map(({ assignmentId }) => assignmentId));
  });
  const shown = assignments.filter(({ assignmentId }) => showAll || firstIds.has(assignmentId));
  const hiddenCount = assignments.length - shown.length;

  if (assignments.length === 0) return <p className={styles.empty}>No steps yet.</p>;
  return (
    <>
      {shown.map(({ assignmentId, assignmentTitle, steps }) => (
        <section key={assignmentId} className={styles.assignment} aria-labelledby={`assignment-${assignmentId}`}>
          <h2 id={`assignment-${assignmentId}`} className={styles.assignmentTitle}>
            {assignmentTitle}
          </h2>
          <div className={styles.cards}>
            {steps.map((step) => (
              <GraderStepCard
                key={step.stepId}
                step={step}
                student={student}
                canOverride={work.canOverrideGrade && !shared.readOnly}
                {...shared}
              />
            ))}
          </div>
        </section>
      ))}
      {hiddenCount > 0 && (
        <ShowMore onClick={() => setShowAll(true)}>{`Show ${plural(hiddenCount, 'more assignment')}`}</ShowMore>
      )}
    </>
  );
}
