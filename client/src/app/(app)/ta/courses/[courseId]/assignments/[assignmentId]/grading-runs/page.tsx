'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { GradingRunsView } from '@/app/components/grading-runs';
import { useGradingRunsPage } from '@/lib/hooks/useGradingRunsPage';
import { useStudentCards } from '@/lib/hooks/useStudentCards';

function TaAssignmentGradingRunsPageContent() {
  const params = useParams();
  const courseId = Number(params?.courseId);
  const assignmentId = Number(params?.assignmentId);
  const page = useGradingRunsPage('ta', { courseId, assignmentId });
  const studentCards = useStudentCards('ta');
  const titles = page.scopeTitles;

  return (
    <GradingRunsView
      title="Grading runs"
      subtitle={titles ? `${titles.course} › ${titles.assignment}` : undefined}
      backLink={{
        href: `/ta/courses/${courseId}/assignments/${assignmentId}`,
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

export default function TaAssignmentGradingRunsPage() {
  return (
    <Suspense fallback={null}>
      <TaAssignmentGradingRunsPageContent />
    </Suspense>
  );
}
