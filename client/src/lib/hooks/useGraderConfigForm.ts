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
import { useUnsavedChangesWarning } from './useUnsavedChangesWarning';
import { isTemporaryFailure, SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { dismissNotification, notifyError } from '@/lib/notifications';

const SAVE_FAILED_KEY = 'config-save';

function notifySaveFailed(reasons: string[]): void {
  notifyError("The config wasn't saved.", { key: SAVE_FAILED_KEY, details: reasons });
}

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
  const [canRetry, setCanRetry] = useState(false);
  // Changing it loads the form again
  const [reloadKey, setReloadKey] = useState(0);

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
            // The default's settings are the starting point; what it says about itself isn't
            setDraft({ ...draftFromConfig(base, ''), description: '', notes: '' });
          } else {
            setLoadError(list.success ? 'The app default config is missing.' : list.error.message);
            setCanRetry(!list.success && isTemporaryFailure(list.error.code));
          }
        } else {
          const res = await getGraderConfig(configId);
          if (cancelled) return;
          if (res.success) {
            setConfig(res.data);
            setDraft(draftFromConfig(res.data));
          } else {
            setLoadError(res.error.message);
            setCanRetry(isTemporaryFailure(res.error.code));
          }
        }
      } catch {
        if (cancelled) return;
        setLoadError(SERVER_UNREACHABLE_MESSAGE);
        setCanRetry(true);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [configId, reloadKey]);

  const retry = useCallback(() => {
    setLoaded(false);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  }, []);

  // What was wrong with this form is no use on the next page
  useEffect(() => () => dismissNotification(SAVE_FAILED_KEY), []);

  useUnsavedChangesWarning(isDirty);

  const onChange = useCallback((patch: Partial<GraderConfigDraft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setIsDirty(true);
  }, []);

  const onSave = useCallback(async () => {
    if (!draft) return;
    setSaving(true);
    dismissNotification(SAVE_FAILED_KEY);
    try {
      const body = draftToBody(draft);
      const res = configId === null ? await createGraderConfig(body) : await updateGraderConfig(configId, body);
      if (!res.success) {
        notifySaveFailed(res.error.message.split('\n'));
        return;
      }
      setIsDirty(false);
      router.push(`${GRADER_CONFIGS_PATH}/${res.data.id}`);
    } catch {
      notifySaveFailed([SERVER_UNREACHABLE_MESSAGE]);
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
    onRetry: canRetry ? retry : undefined,
    config,
    draft,
    onChange,
    activeTab,
    onTabChange: setActiveTab,
    onSave,
    onCancel,
    saving,
    isDirty,
    limits,
    usageCount: config?.usageCount ?? 0,
  };
}
