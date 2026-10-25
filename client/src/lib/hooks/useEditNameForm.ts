'use client';

import { useCallback, useState } from 'react';
import type { UserResponseDto } from '@/lib/api/users.api';
import type { ApiResponse } from '@/lib/api/types/ApiResponse.type';
import type { EditNameFormState } from '@/app/components/users/types';

interface UseEditNameFormOptions {
  user: { email: string; firstName: string; lastName: string };
  isCurrentUser: boolean;
  /** Saves the trimmed name: the admin endpoint for any user, or the profile one for yourself */
  save: (name: { firstName: string; lastName: string }) => Promise<ApiResponse<UserResponseDto>>;
  onSaved: (user: UserResponseDto) => void;
}

/** Change name form, for an admin editing anyone or a user editing themselves. It mounts per open. */
export function useEditNameForm({ user, isCurrentUser, save, onSaved }: UseEditNameFormOptions) {
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const name = { firstName: firstName.trim(), lastName: lastName.trim() };
  const canSubmit =
    name.firstName !== '' &&
    name.lastName !== '' &&
    (name.firstName !== user.firstName || name.lastName !== user.lastName);

  const onSubmit = useCallback(async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setErrorMessage(null);
    const res = await save({ firstName: firstName.trim(), lastName: lastName.trim() });
    setSubmitting(false);
    if (res.success && res.data) {
      onSaved(res.data);
    } else {
      setErrorMessage(res.error?.message ?? 'Failed to change name');
    }
  }, [canSubmit, save, firstName, lastName, onSaved]);

  const form: EditNameFormState = {
    mode: 'name',
    currentEmail: user.email,
    firstName,
    setFirstName,
    lastName,
    setLastName,
    isCurrentUser,
    canSubmit,
    submitting,
    errorMessage,
    onSubmit,
  };
  return form;
}
