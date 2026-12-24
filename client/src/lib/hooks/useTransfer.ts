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

const NOTHING: TransferSelection = { courseIds: [], labIds: [], configIds: [] };
const BYTES_PER_MB = 1024 * 1024;

/** Has the browser download a file the API sends as an attachment, without leaving the page. */
function startDownload(url: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = '';
  document.body.append(link);
  link.click();
  link.remove();
}

/** Container logic for Import and export: what can be exported, the selection, and importing. */
export function useTransfer() {
  const [options, setOptions] = useState<TransferOptionsDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selection, setSelection] = useState<TransferSelection>(NOTHING);
  const [exporting, setExporting] = useState(false);
  const [exportErrors, setExportErrors] = useState<string[]>([]);
  const [exportNotice, setExportNotice] = useState<ExportNotice | null>(null);
  const [importingName, setImportingName] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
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
    setExportErrors([]);
    setExportNotice(null);
    // Checked first: a problem shows here, where the download itself could only fail
    const res = await getExportSummary(selection);
    setExporting(false);
    if (!res.success) {
      setExportErrors(res.error.message.split('\n'));
      return;
    }
    startDownload(exportUrl(selection));
    setExportNotice(toExportNotice(res.data, options?.maxImportMb ?? Infinity));
  };

  const onImport = async (file: File) => {
    setImportErrors([]);
    setImportOutcome(null);
    if (options && file.size > options.maxImportMb * BYTES_PER_MB) {
      setImportErrors([
        `${file.name} exceeds this server's ${options.maxImportMb} MB import limit. Export fewer items at a time and try again.`,
      ]);
      return;
    }
    setImportingName(file.name);
    const res = await importTransferFile(file);
    setImportingName(null);
    if (!res.success) {
      setImportErrors(res.error.message.split('\n'));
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
    groups,
    maxImportMb: options?.maxImportMb ?? null,
    isSelected: (key: TransferGroupKey, id: number) => selection[key].includes(id),
    selectedCount: selection.courseIds.length + selection.labIds.length + selection.configIds.length,
    onToggle,
    onToggleAll,
    onExport,
    exporting,
    exportErrors,
    exportNotice,
    onImport,
    importingName,
    importErrors,
    importOutcome,
  };
}
