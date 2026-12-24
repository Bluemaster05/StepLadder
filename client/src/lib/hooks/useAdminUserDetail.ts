'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getProfile } from '@/lib/api/auth.api';
import { deleteUser, getUserById, getUserRoleOptions } from '@/lib/api/users.api';
import type { RoleOptionDto, UserResponseDto } from '@/lib/api/users.api';
import { isTemporaryFailure, SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import {
  accountTypeLabel,
  toAccountTypeOptions,
  toUserItem,
  type UserField,
  type UserItem,
} from '@/app/components/users/types';
import { notifySuccess } from '@/lib/notifications';

export const ADMIN_USERS_PATH = '/teacher/users';

export function userHref(id: number): string {
  return `${ADMIN_USERS_PATH}/${id}`;
}

/** One account, for platform admins: change its role, name, email or password, or delete it. */
export function useAdminUserDetail(userId: number) {
  const router = useRouter();
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<{ userId: number; user: UserItem | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Which role changes the server would refuse; null until loaded (or if it failed to load)
  const [roleOptions, setRoleOptions] = useState<RoleOptionDto[] | null>(null);
  // Bumped to load the role options again, after the roles change
  const [roleOptionsToken, setRoleOptionsToken] = useState(0);
  const [canRetry, setCanRetry] = useState(false);
  // Changing it loads the user again
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState<UserField | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // A malformed id in the address is a user that doesn't exist; there's nothing to load
  const validId = Number.isInteger(userId) && userId > 0;

  useEffect(() => {
    let cancelled = false;
    getProfile()
      .then((res) => {
        if (!cancelled && res.success && res.data) setCurrentUserId(res.data.id);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!validId) return;
    let cancelled = false;
    getUserById(userId)
      .then((res) => {
        if (cancelled) return;
        setLoaded({ userId, user: res.success ? toUserItem(res.data, null) : null });
        // A missing user shows the not-found message, not the server's wording
        setError(res.success || res.error.code === '404' ? null : res.error.message);
        setCanRetry(!res.success && isTemporaryFailure(res.error.code));
      })
      .catch(() => {
        if (cancelled) return;
        setLoaded({ userId, user: null });
        setError(SERVER_UNREACHABLE_MESSAGE);
        setCanRetry(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, validId, reloadKey]);

  // Without them the role editor still works; the server then has the last word on a change
  useEffect(() => {
    if (!validId) return;
    let cancelled = false;
    getUserRoleOptions(userId)
      .then((res) => {
        if (!cancelled) setRoleOptions(res.success ? res.data : null);
      })
      .catch(() => {
        if (!cancelled) setRoleOptions(null);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, validId, roleOptionsToken]);

  const current = !validId ? { userId, user: null } : loaded?.userId === userId ? loaded : null;
  const currentItem = current?.user ?? null;
  // isCurrentUser is filled in here so the profile and the user can load in either order
  const user = useMemo(
    () => currentItem && { ...currentItem, isCurrentUser: currentItem.id === currentUserId },
    [currentItem, currentUserId]
  );

  const accountTypeOptions = useMemo(
    () => (user ? toAccountTypeOptions(roleOptions, user.accountType) : []),
    [user, roleOptions]
  );

  const onEdit = useCallback((field: UserField) => setEditing(field), []);

  const onCancelEdit = useCallback(() => setEditing(null), []);

  const onFieldSaved = useCallback((saved: UserResponseDto, field: UserField) => {
    setEditing(null);
    const updated = toUserItem(saved, null);
    setLoaded({ userId: saved.id, user: updated });
    // What's refused depends on the roles they have, so the old answers no longer hold
    if (field === 'role') {
      setRoleOptions(null);
      setRoleOptionsToken((n) => n + 1);
    }
    notifySuccess(
      field === 'role'
        ? `Changed the role to ${accountTypeLabel(updated.accountType).toLowerCase()}.`
        : field === 'name'
          ? `Changed the name to ${updated.name}.`
          : field === 'email'
            ? `Changed the email to ${updated.email}.`
            : `Changed the password for ${updated.name}.`
    );
  }, []);

  const onOpenDelete = useCallback(() => {
    setDeleteError(null);
    setIsDeleteOpen(true);
  }, []);

  const onCloseDelete = useCallback(() => setIsDeleteOpen(false), []);

  // Back to the list, which loads without them
  const onConfirmDelete = useCallback(async () => {
    if (!user) return;
    setDeleting(true);
    setDeleteError(null);
    const res = await deleteUser(user.id);
    if (res.success) {
      router.push(ADMIN_USERS_PATH);
      return;
    }
    setDeleting(false);
    setDeleteError(`Couldn't delete ${user.name}: ${res.error.message}`);
  }, [user, router]);

  const retry = useCallback(() => {
    setLoaded(null);
    setError(null);
    setReloadKey((n) => n + 1);
  }, []);

  return {
    user,
    loading: current === null,
    error: validId ? error : null,
    onRetry: canRetry ? retry : undefined,
    accountTypeOptions,
    editing,
    onEdit,
    onCancelEdit,
    onFieldSaved,
    isDeleteOpen,
    deleting,
    deleteError,
    onOpenDelete,
    onCloseDelete,
    onConfirmDelete,
    backHref: ADMIN_USERS_PATH,
  };
}
