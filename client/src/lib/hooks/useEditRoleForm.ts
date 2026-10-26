'use client';

import { useCallback, useState } from 'react';
import { updateUserRoles, type UserResponseDto } from '@/lib/api/users.api';
import {
  rolesForAccountType,
  type AccountTypeOption,
  type EditRoleFormState,
  type UserItem,
} from '@/app/components/users/types';

interface UseEditRoleFormOptions {
  user: UserItem;
  /** From the server, with the reason each change would be refused */
  options: AccountTypeOption[];
  onSaved: (user: UserResponseDto) => void;
}

/**
 * Change account type. A type the server would refuse can be picked, so the admin sees why,
 * but not submitted: no request is made for it. It mounts per open, so it starts fresh.
 */
export function useEditRoleForm({ user, options, onSaved }: UseEditRoleFormOptions) {
  const [accountType, setAccountType] = useState(user.accountType);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const conflict = options.find((o) => o.type === accountType)?.conflict ?? null;
  const canSubmit = accountType !== user.accountType && conflict === null;

  const onSubmit = useCallback(async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setErrorMessage(null);
    const res = await updateUserRoles(user.id, rolesForAccountType(accountType));
    setSubmitting(false);
    if (res.success) {
      onSaved(res.data);
    } else {
      setErrorMessage(res.error.message);
    }
  }, [canSubmit, user.id, accountType, onSaved]);

  const form: EditRoleFormState = {
    mode: 'role',
    accountType,
    setAccountType: (value) => {
      setAccountType(value);
      setErrorMessage(null);
    },
    options,
    conflict,
    canSubmit,
    submitting,
    errorMessage,
    onSubmit,
  };
  return form;
}
