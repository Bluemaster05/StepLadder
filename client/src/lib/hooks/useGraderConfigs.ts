'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getProfile } from '@/lib/api/auth.api';
import {
  deleteGraderConfig,
  duplicateGraderConfig,
  getGraderLimits,
  importGraderConfig,
  listGraderConfigs,
  updateGraderLimits,
  type GraderConfigExportDto,
  type GraderConfigResponseDto,
  type GraderLimitsDto,
} from '@/lib/api/grader-configs.api';
import type { PlatformLimitsDraft } from '@/app/components/grader-configs/types';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { actionErrors, dismissNotification, notifyError, notifySuccess } from '@/lib/notifications';
import { useErrorSnackbar } from './useErrorSnackbar';

const actionError = actionErrors('grader-configs');

export const GRADER_CONFIGS_PATH = '/teacher/grader-configs';
const IMPORT_FAILED_KEY = 'config-import';

function notifyImportFailed(reasons: string[]): void {
  notifyError('Could not import grader config.', { key: IMPORT_FAILED_KEY, details: reasons });
}

/**
 * Just enough shape to send to the server, which checks every field. Anything else is
 * reported here, before a request, so a wrong file gets a plain message.
 */
function isExportFile(value: unknown): value is GraderConfigExportDto {
  return (
    typeof value === 'object' &&
    value !== null &&
    'format' in value &&
    'config' in value &&
    typeof value.config === 'object' &&
    value.config !== null
  );
}

function limitsToDraft(limits: GraderLimitsDto): PlatformLimitsDraft {
  return {
    maxGraderTimeoutSeconds: String(limits.maxGraderTimeoutSeconds),
    maxGraderMemoryMb: String(limits.maxGraderMemoryMb),
    maxUploadMb: String(limits.maxUploadMb),
    maxBuildSeconds: String(limits.maxBuildSeconds),
    maxBuildMemoryMb: String(limits.maxBuildMemoryMb),
    maxImageMb: String(limits.maxImageMb),
    sandboxShellEnabled: limits.sandboxShellEnabled,
    agentAccessEnabled: limits.agentAccessEnabled,
    maxSandboxSessions: String(limits.maxSandboxSessions),
    gradingConcurrency: String(limits.gradingConcurrency),
    sandboxConcurrency: String(limits.sandboxConcurrency),
    graderCpuLimit: String(limits.graderCpuLimit),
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
    maxBuildSeconds: '',
    maxBuildMemoryMb: '',
    maxImageMb: '',
    sandboxShellEnabled: true,
    agentAccessEnabled: true,
    maxSandboxSessions: '',
    gradingConcurrency: '',
    sandboxConcurrency: '',
    graderCpuLimit: '',
  });
  const [busyConfigId, setBusyConfigId] = useState<number | null>(null);
  const [savingLimits, setSavingLimits] = useState(false);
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
          setError(SERVER_UNREACHABLE_MESSAGE);
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  const [importing, setImporting] = useState(false);

  const onImport = useCallback(
    async (file: File) => {
      setImporting(true);
      dismissNotification(IMPORT_FAILED_KEY);
      try {
        let parsed: unknown;
        try {
          parsed = JSON.parse(await file.text());
        } catch {
          notifyImportFailed([`${file.name} isn't valid JSON.`]);
          return;
        }
        if (!isExportFile(parsed)) {
          notifyImportFailed([
            'Invalid grader config file. Expected format "stepladder-grader-config" with version and config fields.',
          ]);
          return;
        }
        const res = await importGraderConfig(parsed);
        if (res.success) {
          router.push(`${GRADER_CONFIGS_PATH}/${res.data.id}`);
        } else {
          notifyImportFailed(res.error.message.split('\n'));
        }
      } catch {
        notifyImportFailed([SERVER_UNREACHABLE_MESSAGE]);
      } finally {
        setImporting(false);
      }
    },
    [router]
  );

  const onDuplicate = useCallback(
    async (id: number) => {
      actionError.clear();
      setBusyConfigId(id);
      try {
        const res = await duplicateGraderConfig(id);
        if (res.success) {
          router.push(`${GRADER_CONFIGS_PATH}/${res.data.id}`);
        } else {
          actionError.show(res.error.message);
        }
      } catch {
        actionError.show(SERVER_UNREACHABLE_MESSAGE);
      } finally {
        setBusyConfigId(null);
      }
    },
    [router]
  );

  const onDelete = useCallback(async (id: number) => {
    actionError.clear();
    setBusyConfigId(id);
    try {
      const res = await deleteGraderConfig(id);
      if (res.success) {
        notifySuccess('Config deleted.');
        setRefreshToken((t) => t + 1);
      } else {
        actionError.show(res.error.message);
      }
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setBusyConfigId(null);
    }
  }, []);

  const onSaveLimits = useCallback(async () => {
    actionError.clear();
    setSavingLimits(true);
    try {
      const res = await updateGraderLimits({
        maxGraderTimeoutSeconds: Number(limitsDraft.maxGraderTimeoutSeconds),
        maxGraderMemoryMb: Number(limitsDraft.maxGraderMemoryMb),
        maxUploadMb: Number(limitsDraft.maxUploadMb),
        maxBuildSeconds: Number(limitsDraft.maxBuildSeconds),
        maxBuildMemoryMb: Number(limitsDraft.maxBuildMemoryMb),
        maxImageMb: Number(limitsDraft.maxImageMb),
        sandboxShellEnabled: limitsDraft.sandboxShellEnabled,
        agentAccessEnabled: limitsDraft.agentAccessEnabled,
        maxSandboxSessions: Number(limitsDraft.maxSandboxSessions),
        gradingConcurrency: Number(limitsDraft.gradingConcurrency),
        sandboxConcurrency: Number(limitsDraft.sandboxConcurrency),
        graderCpuLimit: Number(limitsDraft.graderCpuLimit),
      });
      if (res.success) {
        setLimits(res.data);
        setLimitsDraft(limitsToDraft(res.data));
        notifySuccess('Limits saved.');
      } else {
        actionError.show("The limits weren't saved.", { details: res.error.message.split('\n') });
      }
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setSavingLimits(false);
    }
  }, [limitsDraft]);

  const onRetry = useCallback(() => {
    setLoaded(false);
    setError(null);
    setRefreshToken((t) => t + 1);
  }, []);

  const hasConfigs = configs.length > 0;
  useErrorSnackbar('configs-refresh', hasConfigs ? error : null);

  return {
    onImport,
    importing,
    configs,
    loading: !loaded,
    error: hasConfigs ? null : error,
    onRetry,
    isAdmin,
    limits,
    limitsDraft,
    onLimitsDraftChange: (patch: Partial<PlatformLimitsDraft>) =>
      setLimitsDraft((d) => ({ ...d, ...patch })),
    onSaveLimits,
    savingLimits,
    busyConfigId,
    onDuplicate,
    onDelete,
    newHref: `${GRADER_CONFIGS_PATH}/new`,
    configHref: (id: number) => `${GRADER_CONFIGS_PATH}/${id}`,
  };
}
