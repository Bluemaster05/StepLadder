'use client';

import { useCallback, useState } from 'react';
import type { StepResponseDto } from '@/lib/api/steps.api';
import { useZipBrowser, type ZipSource } from '@/lib/hooks/useZipBrowser';
import { ZipBrowserModal, type BrowseSubmissionFiles } from '@/app/components/zip-browser';

interface ZipBrowserModalContainerProps {
  title: string;
  source: ZipSource;
  onClose: () => void;
  onSaved?: (step: StepResponseDto) => void;
}

/** The files inside a zip. Mount it when it opens. */
export function ZipBrowserModalContainer({ title, source, onClose, onSaved }: ZipBrowserModalContainerProps) {
  const browser = useZipBrowser({ source, onClose, onSaved });
  return <ZipBrowserModal title={title} browser={browser} />;
}

/** For pages that show submissions: the callback their views take, and the dialog it opens. */
export function useSubmissionFilesModal() {
  const [open, setOpen] = useState<{ submissionId: number; fileName: string } | null>(null);
  const onBrowseFiles: BrowseSubmissionFiles = useCallback(
    (submissionId, fileName) => setOpen({ submissionId, fileName }),
    []
  );
  const filesModal = open && (
    <ZipBrowserModalContainer
      key={open.submissionId}
      title={open.fileName}
      source={{ kind: 'submission', submissionId: open.submissionId }}
      onClose={() => setOpen(null)}
    />
  );
  return { onBrowseFiles, filesModal };
}
