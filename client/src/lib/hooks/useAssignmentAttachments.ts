'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  attachmentFileUrl,
  deleteAssignmentAttachment,
  getAssignmentAttachments,
  uploadAssignmentAttachment,
} from '@/lib/api/assignment-attachments.api';
import type { AttachmentItem, AttachmentsState } from '@/app/components/assignment/types';

/**
 * Loads an assignment's attachments as display items. Teachers also get `upload` and
 * `remove`; the student and TA pages only read.
 */
export function useAssignmentAttachments(assignmentId: number) {
  const [items, setItems] = useState<AttachmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploadingNames, setUploadingNames] = useState<string[]>([]);
  const [removingId, setRemovingId] = useState<number | null>(null);

  // `loading` is only true until the first load; reloads after a change keep the list showing
  const applyList = useCallback(
    (res: Awaited<ReturnType<typeof getAssignmentAttachments>>) => {
      if (res.success) {
        setItems(
          res.data.map((a) => ({
            ...a,
            viewUrl: attachmentFileUrl(assignmentId, a.id),
            downloadUrl: attachmentFileUrl(assignmentId, a.id, true),
          }))
        );
        setError(null);
      } else {
        setError(res.error.message);
      }
      setLoading(false);
    },
    [assignmentId]
  );

  const load = useCallback(
    async () => applyList(await getAssignmentAttachments(assignmentId)),
    [assignmentId, applyList]
  );

  useEffect(() => {
    let cancelled = false;
    getAssignmentAttachments(assignmentId).then((res) => {
      if (!cancelled) applyList(res);
    });
    return () => {
      cancelled = true;
    };
  }, [assignmentId, applyList]);

  /** Uploads files one at a time, so one bad file doesn't stop the others. */
  const upload = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setError(null);
      setUploadingNames(files.map((f) => f.name));
      const failures: string[] = [];
      for (const file of files) {
        const res = await uploadAssignmentAttachment(assignmentId, file);
        if (!res.success) failures.push(`${file.name}: ${res.error.message}`);
        setUploadingNames((names) => names.filter((n) => n !== file.name));
      }
      await load();
      if (failures.length > 0) setError(failures.join(' '));
    },
    [assignmentId, load]
  );

  const remove = useCallback(
    async (attachmentId: number) => {
      setError(null);
      setRemovingId(attachmentId);
      const res = await deleteAssignmentAttachment(assignmentId, attachmentId);
      if (res.success) {
        setItems((prev) => prev.filter((a) => a.id !== attachmentId));
      } else {
        setError(res.error.message);
      }
      setRemovingId(null);
    },
    [assignmentId]
  );

  const state: AttachmentsState = { items, loading, error, uploadingNames, removingId };
  return { state, upload, remove };
}
