'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getProfile } from '@/lib/api/auth.api';
import {
  deleteGraderConfig,
  duplicateGraderConfig,
  getGraderLimits,
  listGraderConfigs,
  updateGraderLimits,
  type GraderConfigResponseDto,
  type GraderLimitsDto,
} from '@/lib/api/grader-configs.api';
import type { PlatformLimitsDraft } from '@/app/components/grader-configs/types';

export const GRADER_CONFIGS_PATH = '/teacher/grader-configs';

function limitsToDraft(limits: GraderLimitsDto): PlatformLimitsDraft {
  return {
    maxGraderTimeoutSeconds: String(limits.maxGraderTimeoutSeconds),
    maxGraderMemoryMb: String(limits.maxGraderMemoryMb),
    maxUploadMb: String(limits.maxUploadMb),
  };
}

/** Whether the signed-in user is a platform admin (who edits the default and the caps). */
export function useIsPlatformAdmin(): boolean {
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getProfile()
      .then((res) => {
        if (!cancelled && res.success && res.data) setIsAdmin(res.data.roles.includes('PLATFORM_ADMIN'));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return isAdmin;
}

/** Container logic for the grader configs list: configs, duplicate/delete, and platform caps. */
export function useGraderConfigs() {
  const router = useRouter();
  const isAdmin = useIsPlatformAdmin();
  const [configs, setConfigs] = useState<GraderConfigResponseDto[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limits, setLimits] = useState<GraderLimitsDto | null>(null);
  const [limitsDraft, setLimitsDraft] = useState<PlatformLimitsDraft>({
    maxGraderTimeoutSeconds: '',
    maxGraderMemoryMb: '',
    maxUploadMb: '',
  });
  const [busyConfigId, setBusyConfigId] = useState<number | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [savingLimits, setSavingLimits] = useState(false);
  const [limitsMessage, setLimitsMessage] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listGraderConfigs(), getGraderLimits()])
      .then(([list, lim]) => {
        if (cancelled) return;
        if (list.success) setConfigs(list.data);
        if (lim.success) {
          setLimits(lim.data);
          setLimitsDraft(limitsToDraft(lim.data));
        }
        setError(list.success ? null : list.error.message);
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Could not reach the server.');
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  const onDuplicate = useCallback(
    async (id: number) => {
      setBusyConfigId(id);
      setActionMessage(null);
      try {
        const res = await duplicateGraderConfig(id);
        if (res.success) {
          router.push(`${GRADER_CONFIGS_PATH}/${res.data.id}`);
        } else {
          setActionMessage(res.error.message);
        }
      } catch {
        setActionMessage('Could not reach the server.');
      } finally {
        setBusyConfigId(null);
      }
    },
    [router]
  );

  const onDelete = useCallback(async (id: number) => {
    setBusyConfigId(id);
    setActionMessage(null);
    try {
      const res = await deleteGraderConfig(id);
      if (res.success) {
        setActionMessage('Config deleted.');
        setRefreshToken((t) => t + 1);
      } else {
        setActionMessage(res.error.message);
      }
    } catch {
      setActionMessage('Could not reach the server.');
    } finally {
      setBusyConfigId(null);
    }
  }, []);

  const onSaveLimits = useCallback(async () => {
    setSavingLimits(true);
    setLimitsMessage(null);
    try {
      const res = await updateGraderLimits({
        maxGraderTimeoutSeconds: Number(limitsDraft.maxGraderTimeoutSeconds),
        maxGraderMemoryMb: Number(limitsDraft.maxGraderMemoryMb),
        maxUploadMb: Number(limitsDraft.maxUploadMb),
      });
      if (res.success) {
        setLimits(res.data);
        setLimitsDraft(limitsToDraft(res.data));
        setLimitsMessage('Limits saved.');
      } else {
        setLimitsMessage(res.error.message.split('\n').join(' '));
      }
    } catch {
      setLimitsMessage('Could not reach the server.');
    } finally {
      setSavingLimits(false);
    }
  }, [limitsDraft]);

  return {
    configs,
    loading: !loaded,
    error,
    isAdmin,
    limits,
    limitsDraft,
    onLimitsDraftChange: (patch: Partial<PlatformLimitsDraft>) =>
      setLimitsDraft((d) => ({ ...d, ...patch })),
    onSaveLimits,
    savingLimits,
    limitsMessage,
    busyConfigId,
    actionMessage,
    onDuplicate,
    onDelete,
    newHref: `${GRADER_CONFIGS_PATH}/new`,
    configHref: (id: number) => `${GRADER_CONFIGS_PATH}/${id}`,
  };
}
