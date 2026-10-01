'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  createGraderConfig,
  duplicateGraderConfig,
  getGraderConfig,
  getGraderConfigUsage,
  getGraderLimits,
  listGraderConfigs,
  updateGraderConfig,
  type GraderConfigResponseDto,
  type GraderConfigUsageStepDto,
  type GraderLimitsDto,
} from '@/lib/api/grader-configs.api';
import {
  draftFromConfig,
  draftToBody,
  type GraderConfigDraft,
} from '@/app/components/grader-configs/types';
import { GRADER_CONFIGS_PATH } from './useGraderConfigs';

const SAVED_NOTICE_MS = 2500;

/**
 * Container logic for creating (configId null) or editing a grader config. A new config
 * starts from the app default's values.
 */
export function useGraderConfigForm(configId: number | null) {
  const router = useRouter();
  const [config, setConfig] = useState<GraderConfigResponseDto | null>(null);
  const [draft, setDraft] = useState<GraderConfigDraft | null>(null);
  const [limits, setLimits] = useState<GraderLimitsDto | null>(null);
  const [usage, setUsage] = useState<GraderConfigUsageStepDto[] | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveErrors, setSaveErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const lim = await getGraderLimits();
        if (cancelled) return;
        if (lim.success) setLimits(lim.data);

        if (configId === null) {
          const list = await listGraderConfigs();
          if (cancelled) return;
          const base = list.success ? list.data.find((c) => c.isSystemDefault) : undefined;
          if (base) {
            setDraft(draftFromConfig(base, ''));
          } else {
            setLoadError(list.success ? 'The app default config is missing.' : list.error.message);
          }
        } else {
          const [res, used] = await Promise.all([getGraderConfig(configId), getGraderConfigUsage(configId)]);
          if (cancelled) return;
          if (res.success) {
            setConfig(res.data);
            setDraft(draftFromConfig(res.data));
          } else {
            setLoadError(res.error.message);
          }
          if (used.success) setUsage(used.data);
        }
      } catch {
        if (!cancelled) setLoadError('Could not reach the server.');
      } finally {
        if (!cancelled) setLoaded(true);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [configId]);

  const onChange = useCallback((patch: Partial<GraderConfigDraft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setSaved(false);
  }, []);

  const onSave = useCallback(async () => {
    if (!draft) return;
    setSaving(true);
    setSaveErrors([]);
    try {
      const body = draftToBody(draft);
      const res = configId === null ? await createGraderConfig(body) : await updateGraderConfig(configId, body);
      if (!res.success) {
        setSaveErrors(res.error.message.split('\n'));
        return;
      }
      if (configId === null) {
        router.push(`${GRADER_CONFIGS_PATH}/${res.data.id}`);
        return;
      }
      setConfig(res.data);
      setDraft(draftFromConfig(res.data));
      setSaved(true);
      setTimeout(() => setSaved(false), SAVED_NOTICE_MS);
    } catch {
      setSaveErrors(['Could not reach the server. Try again in a moment.']);
    } finally {
      setSaving(false);
    }
  }, [draft, configId, router]);

  const onDuplicate = useCallback(async () => {
    if (configId === null) return;
    setIsDuplicating(true);
    try {
      const res = await duplicateGraderConfig(configId);
      if (res.success) router.push(`${GRADER_CONFIGS_PATH}/${res.data.id}`);
      else setSaveErrors([res.error.message]);
    } catch {
      setSaveErrors(['Could not reach the server.']);
    } finally {
      setIsDuplicating(false);
    }
  }, [configId, router]);

  return {
    mode: configId === null ? ('create' as const) : ('edit' as const),
    backHref: GRADER_CONFIGS_PATH,
    loading: !loaded,
    loadError,
    config,
    draft,
    onChange,
    onSave,
    saving,
    saveErrors,
    saved,
    limits,
    usage,
    usageHref: (step: GraderConfigUsageStepDto) =>
      `/teacher/courses/${step.courseId}/assignments/${step.assignmentId}`,
    onDuplicate,
    isDuplicating,
  };
}
