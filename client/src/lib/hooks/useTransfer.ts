'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  exportUrl,
  getExportSummary,
  getTransferOptions,
  importTransferFile,
  type TransferOptionsDto,
  type TransferSelection,
} from '@/lib/api/transfer.api';
import {
  toExportNotice,
  toImportOutcome,
  toTransferGroups,
  type ExportNotice,
  type ImportOutcome,
  type TransferGroupKey,
} from '@/app/components/transfer/types';
import { dismissNotification, notifyError } from '@/lib/notifications';
import { UNCHECKED } from './useApiFileLinks';

const NOTHING: TransferSelection = { courseIds: [], labIds: [], configIds: [] };
const BYTES_PER_MB = 1024 * 1024;
const EXPORT_FAILED_KEY = 'transfer-export';
const IMPORT_FAILED_KEY = 'transfer-import';

function notifyImportFailed(reasons: string[]): void {
  notifyError('Import failed. Nothing was added.', { key: IMPORT_FAILED_KEY, details: reasons });
}

/** Has the browser download a file the API sends as an attachment, without leaving the page. */
function startDownload(url: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = '';
  // The summary was already checked, and a check would build the whole export twice
  link.dataset[UNCHECKED] = 'true';
  document.body.append(link);
  link.click();
  link.remove();
}

/** Container logic for Import and export: what can be exported, the selection, and importing. */
export function useTransfer() {
  const [options, setOptions] = useState<TransferOptionsDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Changing it loads the options again
  const [reloadKey, setReloadKey] = useState(0);
  const [selection, setSelection] = useState<TransferSelection>(NOTHING);
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<ExportNotice | null>(null);
  const [importingName, setImportingName] = useState<string | null>(null);
  const [importOutcome, setImportOutcome] = useState<ImportOutcome | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getTransferOptions().then((res) => {
      if (cancelled) return;
      if (res.success) setOptions(res.data);
      else setLoadError(res.error.message);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const onRetry = useCallback(() => {
    setLoadError(null);
    setReloadKey((key) => key + 1);
  }, []);

  const groups = useMemo(() => (options ? toTransferGroups(options) : []), [options]);

  const onToggle = useCallback((key: TransferGroupKey, id: number) => {
    setExportNotice(null);
    setSelection((current) => ({
      ...current,
      [key]: current[key].includes(id) ? current[key].filter((other) => other !== id) : [...current[key], id],
    }));
  }, []);

  const onToggleAll = (key: TransferGroupKey) => {
    const ids = groups.find((group) => group.key === key)?.items.map((item) => item.id) ?? [];
    setExportNotice(null);
    setSelection((current) => ({ ...current, [key]: current[key].length === ids.length ? [] : ids }));
  };

  const onExport = async () => {
    setExporting(true);
    dismissNotification(EXPORT_FAILED_KEY);
    setExportNotice(null);
    // Checked first: a problem shows here, where the download itself could only fail
    const res = await getExportSummary(selection);
    setExporting(false);
    if (!res.success) {
      notifyError('Export failed.', { key: EXPORT_FAILED_KEY, details: res.error.message.split('\n') });
      return;
    }
    startDownload(exportUrl(selection));
    setExportNotice(toExportNotice(res.data, options?.maxImportMb ?? Infinity));
  };

  const onImport = async (file: File) => {
    dismissNotification(IMPORT_FAILED_KEY);
    setImportOutcome(null);
    if (options && file.size > options.maxImportMb * BYTES_PER_MB) {
      notifyImportFailed([
        `${file.name} exceeds this server's ${options.maxImportMb} MB import limit. Export fewer items at a time and try again.`,
      ]);
      return;
    }
    setImportingName(file.name);
    const res = await importTransferFile(file);
    setImportingName(null);
    if (!res.success) {
      notifyImportFailed(res.error.message.split('\n'));
      return;
    }
    setImportOutcome(toImportOutcome(res.data));
    // Puts the new courses in the sidebar, and in the list below
    window.dispatchEvent(new Event('courses-updated'));
    const reloaded = await getTransferOptions();
    if (reloaded.success) setOptions(reloaded.data);
  };

  return {
    loading: options === null && loadError === null,
    loadError,
    onRetry,
    groups,
    maxImportMb: options?.maxImportMb ?? null,
    isSelected: (key: TransferGroupKey, id: number) => selection[key].includes(id),
    selectedCount: selection.courseIds.length + selection.labIds.length + selection.configIds.length,
    onToggle,
    onToggleAll,
    onExport,
    exporting,
    exportNotice,
    onImport,
    importingName,
    importOutcome,
  };
}
