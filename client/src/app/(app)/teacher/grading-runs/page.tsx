'use client';

import { Suspense } from 'react';
import { GradingRunsView } from '@/app/components/grading-runs';
import { useGradingRunsPage } from '@/lib/hooks/useGradingRunsPage';
import { useStudentCards } from '@/lib/hooks/useStudentCards';

function TeacherGradingRunsPageContent() {
  const page = useGradingRunsPage('teacher');
  const studentCards = useStudentCards('teacher');

  return (
    <GradingRunsView
      title="Grading runs"
      fixedScope={false}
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

export default function TeacherGradingRunsPage() {
  return (
    <Suspense fallback={null}>
      <TeacherGradingRunsPageContent />
    </Suspense>
  );
}
