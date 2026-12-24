'use client';

import { TransferView } from '@/app/components/transfer';
import { useTransfer } from '@/lib/hooks/useTransfer';

export default function TeacherTransferPage() {
  const page = useTransfer();

  return (
    <TransferView
      loading={page.loading}
      loadError={page.loadError}
      groups={page.groups}
      maxImportMb={page.maxImportMb}
      isSelected={page.isSelected}
      selectedCount={page.selectedCount}
      onToggle={page.onToggle}
      onToggleAll={page.onToggleAll}
      onExport={() => void page.onExport()}
      exporting={page.exporting}
      exportErrors={page.exportErrors}
      exportNotice={page.exportNotice}
      onImport={(file) => void page.onImport(file)}
      importingName={page.importingName}
      importErrors={page.importErrors}
      importOutcome={page.importOutcome}
    />
  );
}
