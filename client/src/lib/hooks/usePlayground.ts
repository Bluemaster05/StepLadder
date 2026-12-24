'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createLab, deleteLab, listLabs, type LabSummaryDto } from '@/lib/api/labs.api';
import { listGraderConfigs } from '@/lib/api/grader-configs.api';
import { toConfigOptions, type GraderConfigOption } from '@/app/components/grader-configs/types';
import { labHref } from '@/app/components/playground/types';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { actionErrors } from '@/lib/notifications';

const actionError = actionErrors('playground');

/** Container logic for the playground's list of labs: load, create (then open), delete. */
export function usePlayground() {
  const router = useRouter();
  const [labs, setLabs] = useState<LabSummaryDto[]>([]);
  const [configOptions, setConfigOptions] = useState<GraderConfigOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Changing it loads the labs again
  const [reloadKey, setReloadKey] = useState(0);
  const [newName, setNewName] = useState('');
  const [newFromConfigId, setNewFromConfigId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [busyLabId, setBusyLabId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [labsRes, configsRes] = await Promise.all([listLabs(), listGraderConfigs()]);
        if (cancelled) return;
        if (labsRes.success) setLabs(labsRes.data);
        else setError(labsRes.error.message);
        if (configsRes.success) setConfigOptions(toConfigOptions(configsRes.data));
      } catch {
        if (!cancelled) setError(SERVER_UNREACHABLE_MESSAGE);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const onRetry = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadKey((key) => key + 1);
  }, []);

  const onCreate = useCallback(async () => {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    setCreateError(null);
    try {
      const res = await createLab(name, newFromConfigId ?? undefined);
      if (!res.success) {
        setCreateError(res.error.message);
        return;
      }
      router.push(labHref(res.data.id));
    } catch {
      setCreateError(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setCreating(false);
    }
  }, [newName, newFromConfigId, router]);

  const onDelete = useCallback(async (id: number) => {
    actionError.clear();
    setBusyLabId(id);
    try {
      const res = await deleteLab(id);
      if (res.success) setLabs((all) => all.filter((lab) => lab.id !== id));
      else actionError.show(res.error.message);
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setBusyLabId(null);
    }
  }, []);

  return {
    labs,
    loading,
    error,
    onRetry,
    labHref,
    configOptions,
    newName,
    onNewNameChange: setNewName,
    newFromConfigId,
    onNewFromConfigChange: setNewFromConfigId,
    onCreate,
    creating,
    createError,
    onDelete,
    busyLabId,
  };
}
