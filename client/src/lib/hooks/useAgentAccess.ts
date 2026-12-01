'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createApiToken,
  getAgentAccess,
  isTokenLifetime,
  revokeApiToken,
  type AgentAccessInfoDto,
  type CreatedApiTokenDto,
  type TokenLifetimeDays,
} from '@/lib/api/agent-access.api';
import { copyText } from '@/lib/clipboard';

const DEFAULT_LIFETIME_DAYS: TokenLifetimeDays = 90;

/** The Coding agents page: the teacher's tokens, making and revoking them, and copying text. */
export function useAgentAccess() {
  const [info, setInfo] = useState<AgentAccessInfoDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [tokenName, setTokenName] = useState('');
  const [lifetimeDays, setLifetimeDays] = useState<TokenLifetimeDays>(DEFAULT_LIFETIME_DAYS);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedApiTokenDto | null>(null);

  const [revokingId, setRevokingId] = useState<number | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(async () => {
    const res = await getAgentAccess();
    if (res.success) {
      setInfo(res.data);
      setLoadError(null);
    } else {
      setLoadError(res.error.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getAgentAccess().then((res) => {
      if (cancelled) return;
      if (res.success) setInfo(res.data);
      else setLoadError(res.error.message);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    []
  );

  const onCreateToken = useCallback(async () => {
    const name = tokenName.trim();
    if (!name) return;
    setCreating(true);
    setCreateError(null);
    const res = await createApiToken(name, lifetimeDays);
    setCreating(false);
    if (!res.success) {
      setCreateError(res.error.message);
      return;
    }
    setCreated(res.data);
    setTokenName('');
    await reload();
  }, [tokenName, lifetimeDays, reload]);

  const onRevoke = useCallback(
    async (tokenId: number) => {
      setRevokingId(tokenId);
      setRevokeError(null);
      const res = await revokeApiToken(tokenId);
      setRevokingId(null);
      if (!res.success) {
        setRevokeError(res.error.message);
        return;
      }
      if (created?.id === tokenId) setCreated(null);
      await reload();
    },
    [created, reload]
  );

  const onCopy = useCallback((key: string, text: string) => {
    void copyText(text).then((ok) => {
      if (!ok) return;
      setCopiedKey(key);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopiedKey(null), 2000);
    });
  }, []);

  return {
    info,
    loading,
    loadError,
    tokenName,
    onTokenNameChange: setTokenName,
    lifetimeDays,
    onLifetimeChange: (days: number) => {
      if (isTokenLifetime(days)) setLifetimeDays(days);
    },
    onCreateToken: () => void onCreateToken(),
    creating,
    createError,
    created,
    onDismissCreated: () => setCreated(null),
    onRevoke: (tokenId: number) => void onRevoke(tokenId),
    revokingId,
    revokeError,
    copiedKey,
    onCopy,
  };
}
