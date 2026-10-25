'use client';

import { useCallback, useEffect, useState } from 'react';
import { getProfile } from '@/lib/api/auth.api';
import { deleteUser, searchUsers, updateUserRoles } from '@/lib/api/users.api';
import type { UserResponseDto } from '@/lib/api/users.api';
import {
  accountTypeLabel,
  rolesForAccountType,
  toUserItem,
  type AccountType,
  type EditUserMode,
  type Role,
  type UserCounts,
  type UserItem,
  type UserRoleFilter,
} from '@/app/components/users/types';

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 300;

interface UsersData {
  /** The search, tab and page these rows are for; anything else means a load is in flight */
  key: string;
  users: UserItem[];
  totalPages: number;
  counts: UserCounts | null;
}

/** Counts after one user's roles change from `before` to `after`. */
function adjustCounts(counts: UserCounts | null, before: Role[], after: Role[]): UserCounts | null {
  if (!counts) return counts;
  const next = { ...counts };
  for (const role of before) next[role] -= 1;
  for (const role of after) next[role] += 1;
  return next;
}

/**
 * The platform admin Users page. Search, role tab and paging run on the server, so it
 * shows 25 users at a time however many accounts there are.
 */
export function useAdminUsersPage() {
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRoleFilter>('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<UsersData | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<number | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editing, setEditing] = useState<{ user: UserItem; mode: EditUserMode } | null>(null);
  // Bumped to load the current page again (after creating or deleting a user)
  const [reloadToken, setReloadToken] = useState(0);

  const key = JSON.stringify({ search: debouncedSearch, roleFilter, page, reloadToken });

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

  // A new search starts again from the first page
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    let cancelled = false;
    searchUsers({
      search: debouncedSearch.trim() || undefined,
      role: roleFilter === 'all' ? undefined : roleFilter,
      page,
      pageSize: PAGE_SIZE,
    })
      .then((res) => {
        if (cancelled) return;
        if (!res.success) {
          setData({ key, users: [], totalPages: 1, counts: null });
          setMessage(res.error?.message ?? 'Failed to load users');
        } else if (res.data.items.length === 0 && page > res.data.totalPages) {
          // The last page emptied (e.g. its only user was deleted): show the new last page
          setPage(res.data.totalPages);
        } else {
          setData({
            key,
            users: res.data.items.map((u) => toUserItem(u, null)),
            totalPages: res.data.totalPages,
            counts: res.data.counts,
          });
        }
      })
      .catch(() => {
        if (cancelled) return;
        setData({ key, users: [], totalPages: 1, counts: null });
        setMessage('Could not reach the server.');
      });
    return () => {
      cancelled = true;
    };
  }, [key, debouncedSearch, roleFilter, page]);

  const onSetAccountType = useCallback(async (user: UserItem, type: AccountType) => {
    setBusyUserId(user.id);
    setMessage(null);
    setNotice(null);
    const res = await updateUserRoles(user.id, rolesForAccountType(type));
    setBusyUserId(null);
    if (res.success) {
      const updated = toUserItem(res.data, null);
      setData(
        (prev) =>
          prev && {
            ...prev,
            users: prev.users.map((u) => (u.id === updated.id ? updated : u)),
            counts: adjustCounts(prev.counts, user.roles, updated.roles),
          }
      );
    } else {
      setMessage(
        `Couldn't make ${user.name} a ${accountTypeLabel(type).toLowerCase()}: ${
          res.error?.message ?? 'unknown error'
        }`
      );
    }
  }, []);

  // Reload so the page fills back up from the next one
  const onDeleteUser = useCallback(async (user: UserItem) => {
    setBusyUserId(user.id);
    setMessage(null);
    setNotice(null);
    const res = await deleteUser(user.id);
    setBusyUserId(null);
    if (res.success) {
      setReloadToken((n) => n + 1);
    } else {
      setMessage(`Couldn't delete ${user.name}: ${res.error?.message ?? 'unknown error'}`);
    }
  }, []);

  // A new user may land on any page in email order; reload so the counts and pages update
  const onUserCreated = useCallback(() => {
    setIsCreateOpen(false);
    setReloadToken((n) => n + 1);
  }, []);

  const onEditUser = useCallback((user: UserItem, mode: EditUserMode) => {
    setMessage(null);
    setNotice(null);
    setEditing({ user, mode });
  }, []);

  const onCloseEdit = useCallback(() => setEditing(null), []);

  // The row stays where it is, even if a new name would sort it elsewhere, until the next load
  const onUserEdited = useCallback((saved: UserResponseDto, mode: EditUserMode) => {
    setEditing(null);
    const updated = toUserItem(saved, null);
    setData(
      (prev) =>
        prev && { ...prev, users: prev.users.map((u) => (u.id === updated.id ? updated : u)) }
    );
    setNotice(
      mode === 'name'
        ? `Changed the name to ${updated.name}.`
        : mode === 'email'
          ? `Changed the email for ${updated.name} to ${updated.email}.`
          : `Changed the password for ${updated.name}.`
    );
  }, []);

  const onSearchChange = useCallback((value: string) => {
    setSearchQuery(value);
    setMessage(null);
    setNotice(null);
  }, []);

  const onRoleFilterChange = useCallback((filter: UserRoleFilter) => {
    setRoleFilter(filter);
    setPage(1);
    setMessage(null);
    setNotice(null);
  }, []);

  const totalPages = data?.totalPages ?? 1;
  const onPreviousPage = useCallback(() => setPage((p) => Math.max(1, p - 1)), []);
  const onNextPage = useCallback(
    () => setPage((p) => Math.min(totalPages, p + 1)),
    [totalPages]
  );
  const onOpenCreate = useCallback(() => setIsCreateOpen(true), []);
  const onCloseCreate = useCallback(() => setIsCreateOpen(false), []);

  const current = data?.key === key ? data : null;

  return {
    // isCurrentUser is filled in here so the profile and the list can load in either order
    users: (current?.users ?? []).map((u) => ({ ...u, isCurrentUser: u.id === currentUserId })),
    counts: data?.counts ?? null,
    loading: current === null,
    page,
    totalPages,
    pageSize: PAGE_SIZE,
    onPreviousPage,
    onNextPage,
    searchQuery,
    onSearchChange,
    roleFilter,
    onRoleFilterChange,
    message,
    notice,
    busyUserId,
    onSetAccountType,
    onDeleteUser,
    // isCurrentUser as in `users`, which the stored row may not have had yet
    editing: editing && {
      ...editing,
      user: { ...editing.user, isCurrentUser: editing.user.id === currentUserId },
    },
    onEditUser,
    onCloseEdit,
    onUserEdited,
    isCreateOpen,
    onOpenCreate,
    onCloseCreate,
    onUserCreated,
  };
}
