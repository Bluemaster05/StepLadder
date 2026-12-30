'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  addSignUpDomain,
  getSignUpSettings,
  removeSignUpDomain,
  type SignUpSettingsDto,
} from '@/lib/api/sign-up-domains.api';
import { actionErrors } from '@/lib/notifications';

const actionError = actionErrors('sign-up-domains');

/** The platform admin Sign-up page: the allowed email domains, and adding or removing one. */
export function useSignUpDomainsPage() {
  const [settings, setSettings] = useState<SignUpSettingsDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [domain, setDomain] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSignUpSettings().then((res) => {
      if (cancelled) return;
      if (res.success) setSettings(res.data);
      else setLoadError(res.error.message);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const onRetry = useCallback(() => {
    setLoadError(null);
    setReloadKey((key) => key + 1);
  }, []);

  const onAdd = async () => {
    setAdding(true);
    setAddError(null);
    const res = await addSignUpDomain(domain.trim());
    setAdding(false);
    if (!res.success) {
      setAddError(res.error.message);
      return;
    }
    setDomain('');
    setSettings(
      (prev) =>
        prev && {
          ...prev,
          domains: [...prev.domains, res.data].sort((a, b) => (a.domain < b.domain ? -1 : 1)),
        }
    );
  };

  const onRemove = async (id: number) => {
    actionError.clear();
    setRemovingId(id);
    const res = await removeSignUpDomain(id);
    setRemovingId(null);
    if (!res.success) {
      actionError.show(res.error.message);
      return;
    }
    setSettings((prev) => prev && { ...prev, domains: prev.domains.filter((d) => d.id !== id) });
  };

  return { settings, loadError, onRetry, domain, setDomain, adding, addError, onAdd, removingId, onRemove };
}
