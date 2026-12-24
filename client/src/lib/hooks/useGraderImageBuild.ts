'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getGraderImageBuild,
  isBuildUnfinished,
  type GraderImageBuildDto,
} from '@/lib/api/grader-images.api';
import { GRADER_CONFIGS_PATH } from './useGraderConfigs';
import { isTemporaryFailure, SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { useErrorSnackbar } from './useErrorSnackbar';

const BUILD_POLL_MS = 5000;

/** Container logic for one setup or grader image build: loads it and follows it while it runs. */
export function useGraderImageBuild(configId: number, buildId: number) {
  const [build, setBuild] = useState<GraderImageBuildDto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [canRetry, setCanRetry] = useState(false);
  // Changing it loads the build again
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getGraderImageBuild(buildId)
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setBuild(res.data);
          setLoadError(null);
        } else {
          setLoadError(res.error.message);
          setCanRetry(isTemporaryFailure(res.error.code));
        }
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError(SERVER_UNREACHABLE_MESSAGE);
        setCanRetry(true);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [buildId, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  const retry = useCallback(() => {
    setLoaded(false);
    setLoadError(null);
    reload();
  }, [reload]);

  const running = isBuildUnfinished(build);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(reload, BUILD_POLL_MS);
    return () => clearInterval(timer);
  }, [running, reload]);

  useErrorSnackbar('image-build-refresh', build ? loadError : null);

  return {
    loading: !loaded,
    loadError,
    onRetry: canRetry ? retry : undefined,
    build,
    backHref: `${GRADER_CONFIGS_PATH}/${configId}`,
  };
}
