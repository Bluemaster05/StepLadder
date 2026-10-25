'use client';

import { useCallback, useState } from 'react';
import {
  updateUserEmail,
  updateUserName,
  updateUserPassword,
  type UserResponseDto,
} from '@/lib/api/users.api';
import type { EditUserFormState, EditUserMode, UserItem } from '@/app/components/users/types';

interface UseEditUserFormOptions {
  user: UserItem;
  mode: EditUserMode;
  onSaved: (user: UserResponseDto, mode: EditUserMode) => void;
}

const FAILED: Record<EditUserMode, string> = {
  name: 'Failed to change name',
  email: 'Failed to change email',
  password: 'Failed to change password',
};

/** Change name / change email / change password form for one account. It mounts per open, so it starts fresh. */
export function useEditUserForm({ user, mode, onSaved }: UseEditUserFormOptions) {
  const [value, setValue] = useState(
    mode === 'email' ? user.email : mode === 'name' ? user.firstName : ''
  );
  const [lastName, setLastName] = useState(user.lastName);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const canSubmit =
    mode === 'password' ||
    (mode === 'email' && value.trim() !== user.email) ||
    (mode === 'name' &&
      value.trim() !== '' &&
      lastName.trim() !== '' &&
      (value.trim() !== user.firstName || lastName.trim() !== user.lastName));

  const onSubmit = useCallback(async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setErrorMessage(null);
    const res =
      mode === 'name'
        ? await updateUserName(user.id, { firstName: value.trim(), lastName: lastName.trim() })
        : mode === 'email'
          ? await updateUserEmail(user.id, value.trim())
          : await updateUserPassword(user.id, value);
    setSubmitting(false);
    if (res.success && res.data) {
      onSaved(res.data, mode);
    } else {
      setErrorMessage(res.error?.message ?? FAILED[mode]);
    }
  }, [canSubmit, mode, user.id, value, lastName, onSaved]);

  const form: EditUserFormState = {
    mode,
    currentEmail: user.email,
    value,
    setValue,
    lastName,
    setLastName,
    isCurrentUser: user.isCurrentUser,
    canSubmit,
    submitting,
    errorMessage,
    onSubmit,
  };
  return form;
}
