'use client';

import { Suspense } from 'react';
import { GradingRunsView } from '@/app/components/grading-runs';
import { useGradingRunsPage } from '@/lib/hooks/useGradingRunsPage';

function TeacherGradingRunsPageContent() {
  const page = useGradingRunsPage('teacher');

  return (
    <GradingRunsView
      title="Grading runs"
      subtitle="Autograding across all of your courses: what is queued, what is running, and how each run went."
      fixedScope={false}
      filters={page.filters}
      filterOptions={page.filterOptions}
      onFiltersChange={page.onFiltersChange}
      health={page.health}
      summary={page.summary}
      runs={page.runs}
      loading={page.loading}
      error={page.error}
      hasMore={page.hasMore}
      loadingMore={page.loadingMore}
      onLoadMore={page.loadMore}
      lastUpdatedAt={page.lastUpdatedAt}
      runHref={page.runHref}
      onRerunFailedStep={page.onRerunFailedStep}
      rerunningStepId={page.rerunningStepId}
      rerunMessage={page.rerunMessage}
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
