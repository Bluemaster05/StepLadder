'use client';

import { useCallback, useState } from 'react';
import { updateUserEmail, updateUserPassword, type UserResponseDto } from '@/lib/api/users.api';
import type { EditSignInFormState, UserItem } from '@/app/components/users/types';

type SignInMode = EditSignInFormState['mode'];

interface UseEditUserFormOptions {
  user: UserItem;
  mode: SignInMode;
  onSaved: (user: UserResponseDto, mode: SignInMode) => void;
}

/** Change email / change password form for one account. It mounts per open, so it starts fresh. */
export function useEditUserForm({ user, mode, onSaved }: UseEditUserFormOptions) {
  const [value, setValue] = useState(mode === 'email' ? user.email : '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const canSubmit = mode === 'password' || value.trim() !== user.email;

  const onSubmit = useCallback(async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setErrorMessage(null);
    const res =
      mode === 'email'
        ? await updateUserEmail(user.id, value.trim())
        : await updateUserPassword(user.id, value);
    setSubmitting(false);
    if (res.success && res.data) {
      onSaved(res.data, mode);
    } else {
      setErrorMessage(
        res.error?.message ?? (mode === 'email' ? 'Failed to change email' : 'Failed to change password')
      );
    }
  }, [canSubmit, mode, user.id, value, onSaved]);

  const form: EditSignInFormState = {
    mode,
    currentEmail: user.email,
    value,
    setValue,
    isCurrentUser: user.isCurrentUser,
    canSubmit,
    submitting,
    errorMessage,
    onSubmit,
  };
  return form;
}
