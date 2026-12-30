'use client';

import { Suspense } from 'react';
import { AdminLogsView } from '@/app/components/admin-logs';
import { useCanManagePlatform } from '@/lib/hooks/useAccountRoles';
import { useAdminLogsPage } from '@/lib/hooks/useAdminLogsPage';

function AdminLogsPageContent() {
  const page = useAdminLogsPage();
  const canManage = useCanManagePlatform();

  return (
    <AdminLogsView
      filters={page.filters}
      onFiltersChange={page.onFiltersChange}
      requests={page.requests}
      logs={page.logs}
      loading={page.loading}
      error={page.error}
      onRetry={page.onRetry}
      hasMore={page.hasMore}
      loadingMore={page.loadingMore}
      onLoadMore={page.loadMore}
      onRefresh={page.refresh}
      live={page.live}
      onLiveChange={page.onLiveChange}
      lastUpdatedAt={page.lastUpdatedAt}
      requestHref={page.requestHref}
      gradingRunHref={canManage ? page.gradingRunHref : null}
      expandedLog={page.expandedLog}
      onToggleLog={page.onToggleLog}
      canManage={canManage}
      settings={page.settings}
      settingsOpen={page.settingsOpen}
      onOpenSettings={page.onOpenSettings}
      onCloseSettings={page.onCloseSettings}
      settingsDraft={page.settingsDraft}
      onSettingsDraftChange={page.onSettingsDraftChange}
      onSaveSettings={page.onSaveSettings}
      savingSettings={page.savingSettings}
      settingsMessage={page.settingsMessage}
    />
  );
}

export default function AdminLogsPage() {
  return (
    <Suspense fallback={null}>
      <AdminLogsPageContent />
    </Suspense>
  );
}
