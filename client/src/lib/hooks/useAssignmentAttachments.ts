'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  addAssignmentLink,
  attachmentFileUrl,
  deleteAssignmentAttachment,
  getAssignmentAttachments,
  uploadAssignmentAttachment,
  type AssignmentAttachmentResponseDto,
} from '@/lib/api/assignment-attachments.api';
import type { AttachmentItem, AttachmentsState } from '@/app/components/assignment/types';
import { actionErrors } from '@/lib/notifications';

const actionError = actionErrors('attachments');

/** Where an attachment lives: the whole assignment (null) or one step. */
type Place = number | null;
const placeKey = (stepId: Place) => (stepId === null ? 'assignment' : String(stepId));

function toItem(assignmentId: number, a: AssignmentAttachmentResponseDto): AttachmentItem {
  const isLink = a.kind === 'LINK';
  return {
    ...a,
    viewUrl: isLink && a.url ? a.url : attachmentFileUrl(assignmentId, a.id),
    downloadUrl: isLink ? null : attachmentFileUrl(assignmentId, a.id, true),
  };
}

/**
 * Loads the files and links attached to an assignment and its steps. `state` is the
 * assignment's own; `forPlace(stepId)` gives one step's. Teachers also get `upload`,
 * `addLink` and `remove`; the student and TA pages only read.
 */
export function useAssignmentAttachments(assignmentId: number) {
  const [items, setItems] = useState<AttachmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Uploads and link adds show where they happened
  const [uploading, setUploading] = useState<{ name: string; place: string }[]>([]);
  const [addingLinkAt, setAddingLinkAt] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);

  // `loading` is only true until the first load; reloads after a change keep the list showing
  const applyList = useCallback(
    (res: Awaited<ReturnType<typeof getAssignmentAttachments>>) => {
      if (res.success) {
        setItems(res.data.map((a) => toItem(assignmentId, a)));
        setLoadError(null);
      } else {
        setLoadError(res.error.message);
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
    async (files: File[], stepId: Place = null) => {
      if (files.length === 0) return;
      const place = placeKey(stepId);
      actionError.clear();
      setUploading((prev) => [...prev, ...files.map((f) => ({ name: f.name, place }))]);
      const failures: string[] = [];
      for (const file of files) {
        const res = await uploadAssignmentAttachment(assignmentId, file, stepId);
        if (!res.success) failures.push(`${file.name}: ${res.error.message}`);
        setUploading((prev) => prev.filter((u) => !(u.name === file.name && u.place === place)));
      }
      await load();
      if (failures.length > 0) {
        actionError.show(failures.length === 1 ? 'Could not upload file.' : `Could not upload ${failures.length} files.`, {
          details: failures,
        });
      }
    },
    [assignmentId, load]
  );

  /** Adds a web link. Resolves to whether it was added, so a form can clear itself. */
  const addLink = useCallback(
    async (link: { url: string; title?: string }, stepId: Place = null): Promise<boolean> => {
      actionError.clear();
      setAddingLinkAt(placeKey(stepId));
      const res = await addAssignmentLink(assignmentId, link, stepId);
      setAddingLinkAt(null);
      if (!res.success) {
        actionError.show(res.error.message);
        return false;
      }
      setItems((prev) => [...prev, toItem(assignmentId, res.data)]);
      return true;
    },
    [assignmentId]
  );

  const remove = useCallback(
    async (attachment: AttachmentItem) => {
      actionError.clear();
      setRemovingId(attachment.id);
      const res = await deleteAssignmentAttachment(assignmentId, attachment.id);
      if (res.success) {
        setItems((prev) => prev.filter((a) => a.id !== attachment.id));
      } else {
        actionError.show(res.error.message);
      }
      setRemovingId(null);
    },
    [assignmentId]
  );

  /** The attachments of the assignment itself (null) or of one step. */
  const forPlace = useCallback(
    (stepId: Place): AttachmentsState => {
      const place = placeKey(stepId);
      return {
        items: items.filter((item) => item.stepId === stepId),
        loading,
        // The list loads as one, so its failure shows once, with the assignment's own
        error: stepId === null ? loadError : null,
        uploadingNames: uploading.filter((u) => u.place === place).map((u) => u.name),
        removingId,
        isAddingLink: addingLinkAt === place,
      };
    },
    [items, loading, loadError, uploading, removingId, addingLinkAt]
  );

  return { state: forPlace(null), forPlace, upload, addLink, remove, reload: load };
}
