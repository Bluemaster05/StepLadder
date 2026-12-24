'use client';

import { TransferView } from '@/app/components/transfer';
import { useTransfer } from '@/lib/hooks/useTransfer';

export default function TeacherTransferPage() {
  const page = useTransfer();

  return (
    <TransferView
      loading={page.loading}
      loadError={page.loadError}
      onRetry={page.onRetry}
      groups={page.groups}
      maxImportMb={page.maxImportMb}
      isSelected={page.isSelected}
      selectedCount={page.selectedCount}
      onToggle={page.onToggle}
      onToggleAll={page.onToggleAll}
      onExport={() => void page.onExport()}
      exporting={page.exporting}
      exportNotice={page.exportNotice}
      onImport={(file) => void page.onImport(file)}
      importingName={page.importingName}
      importOutcome={page.importOutcome}
    />
  );
}
