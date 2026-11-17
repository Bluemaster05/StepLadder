'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  createGraderConfig,
  getGraderConfig,
  getGraderLimits,
  listGraderConfigs,
  updateGraderConfig,
  type GraderConfigResponseDto,
  type GraderLimitsDto,
} from '@/lib/api/grader-configs.api';
import {
  draftFromConfig,
  draftToBody,
  type GraderConfigDraft,
  type GraderConfigTab,
} from '@/app/components/grader-configs/types';
import { GRADER_CONFIGS_PATH } from './useGraderConfigs';

/**
 * Container logic for the tabbed form that creates (configId null) or edits a grader config.
 * A new config starts from the app default's values. Saving goes to the config's page.
 */
export function useGraderConfigForm(configId: number | null) {
  const router = useRouter();
  const [config, setConfig] = useState<GraderConfigResponseDto | null>(null);
  const [draft, setDraft] = useState<GraderConfigDraft | null>(null);
  const [limits, setLimits] = useState<GraderLimitsDto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<GraderConfigTab>('basics');
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErrors, setSaveErrors] = useState<string[]>([]);

  const viewHref = configId === null ? GRADER_CONFIGS_PATH : `${GRADER_CONFIGS_PATH}/${configId}`;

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
          const res = await getGraderConfig(configId);
          if (cancelled) return;
          if (res.success) {
            setConfig(res.data);
            setDraft(draftFromConfig(res.data));
          } else {
            setLoadError(res.error.message);
          }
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

  // Ask before closing the tab or reloading with unsaved changes
  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  const onChange = useCallback((patch: Partial<GraderConfigDraft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setIsDirty(true);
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
      setIsDirty(false);
      router.push(`${GRADER_CONFIGS_PATH}/${res.data.id}`);
    } catch {
      setSaveErrors(['Could not reach the server. Try again in a moment.']);
    } finally {
      setSaving(false);
    }
  }, [draft, configId, router]);

  const onCancel = useCallback(() => {
    if (isDirty && !window.confirm('Leave without saving? Your changes will be lost.')) return;
    setIsDirty(false);
    router.push(viewHref);
  }, [isDirty, router, viewHref]);

  return {
    mode: configId === null ? ('create' as const) : ('edit' as const),
    backHref: viewHref,
    backLabel: configId === null ? 'All grader configs' : `Back to ${config?.name ?? 'the config'}`,
    loading: !loaded,
    loadError,
    config,
    draft,
    onChange,
    activeTab,
    onTabChange: setActiveTab,
    onSave,
    onCancel,
    saving,
    saveErrors,
    isDirty,
    limits,
    usageCount: config?.usageCount ?? 0,
  };
}
