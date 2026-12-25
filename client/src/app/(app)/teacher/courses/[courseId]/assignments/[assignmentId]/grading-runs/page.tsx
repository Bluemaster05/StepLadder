'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { GradingRunsView } from '@/app/components/grading-runs';
import { useGradingRunsPage } from '@/lib/hooks/useGradingRunsPage';
import { useStudentCards } from '@/lib/hooks/useStudentCards';

function TeacherAssignmentGradingRunsPageContent() {
  const params = useParams();
  const courseId = Number(params?.courseId);
  const assignmentId = Number(params?.assignmentId);
  const page = useGradingRunsPage('teacher', { courseId, assignmentId });
  const studentCards = useStudentCards('teacher');
  const titles = page.scopeTitles;

  return (
    <GradingRunsView
      title="Grading runs"
      subtitle={titles ? `${titles.course} › ${titles.assignment}` : undefined}
      backLink={{
        href: `/teacher/courses/${courseId}/assignments/${assignmentId}`,
        label: `Back to ${titles?.assignment ?? 'assignment'}`,
      }}
      fixedScope
      archived={page.courseArchived}
      filters={page.filters}
      filterOptions={page.filterOptions}
      onFiltersChange={page.onFiltersChange}
      health={page.health}
      summary={page.summary}
      runs={page.runs}
      loading={page.loading}
      error={page.error}
      onRetry={page.onRetry}
      hasMore={page.hasMore}
      loadingMore={page.loadingMore}
      onLoadMore={page.loadMore}
      lastUpdatedAt={page.lastUpdatedAt}
      runHref={page.runHref}
      studentCards={studentCards}
      onRerunLatest={page.onRerunLatest}
      rerunningStepId={page.rerunningStepId}
    />
  );
}

export default function TeacherAssignmentGradingRunsPage() {
  return (
    <Suspense fallback={null}>
      <TeacherAssignmentGradingRunsPageContent />
    </Suspense>
  );
}
