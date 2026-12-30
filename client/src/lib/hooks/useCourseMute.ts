'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CourseMuteState } from '@/app/components/course';
import { getCourseMute, setCourseMute } from '@/lib/api/courses.api';
import { loadErrorMessage, required } from '@/lib/api/required';
import { actionErrors } from '@/lib/notifications';

const actionError = actionErrors('course-mute');

/** Whether the user muted the course's notifications, and turning that on or off. */
export function useCourseMute(courseId: number): CourseMuteState {
  const [muted, setMuted] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Changing it loads the setting again
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getCourseMute(courseId)
      .then((res) => {
        if (!cancelled) setMuted(required(res).muted);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(loadErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, reloadKey]);

  const onRetry = useCallback(() => {
    setLoadError(null);
    setReloadKey((key) => key + 1);
  }, []);

  const onToggle = useCallback(
    async (next: boolean) => {
      actionError.clear();
      setSaving(true);
      // Shown at once; put back if the save fails
      setMuted(next);
      try {
        setMuted(required(await setCourseMute(courseId, next)).muted);
      } catch (err) {
        setMuted(!next);
        actionError.show(loadErrorMessage(err));
      } finally {
        setSaving(false);
      }
    },
    [courseId]
  );

  return { muted, saving, loadError, onRetry, onToggle };
}
