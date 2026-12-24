'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getGraderImageBuild,
  isBuildUnfinished,
  type GraderImageBuildDto,
} from '@/lib/api/grader-images.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { GRADER_CONFIGS_PATH } from './useGraderConfigs';

const BUILD_POLL_MS = 5000;

/** Container logic for one setup or grader image build: loads it and follows it while it runs. */
export function useGraderImageBuild(configId: number, buildId: number) {
  const [build, setBuild] = useState<GraderImageBuildDto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await getGraderImageBuild(buildId);
      if (res.success) {
        setBuild(res.data);
        setLoadError(null);
      } else {
        setLoadError(res.error.message);
      }
    } catch {
      setLoadError(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setLoaded(true);
    }
  }, [buildId]);

  useEffect(() => {
    let cancelled = false;
    getGraderImageBuild(buildId)
      .then((res) => {
        if (cancelled) return;
        if (res.success) setBuild(res.data);
        else setLoadError(res.error.message);
      })
      .catch(() => {
        if (!cancelled) setLoadError(SERVER_UNREACHABLE_MESSAGE);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [buildId]);

  const running = isBuildUnfinished(build);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => void load(), BUILD_POLL_MS);
    return () => clearInterval(timer);
  }, [running, load]);

  return {
    loading: !loaded,
    loadError,
    build,
    backHref: `${GRADER_CONFIGS_PATH}/${configId}`,
  };
}
