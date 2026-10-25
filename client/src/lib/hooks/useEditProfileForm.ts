'use client';

import { useCallback, useState } from 'react';
import { updateProfile } from '@/lib/api/auth.api';
import type { UserResponseDto } from '@/lib/api/users.api';
import type { ShellUser } from '@/app/components/app-shell/types';
import type { EditUserFormState } from '@/app/components/users/types';

interface UseEditProfileFormOptions {
  user: ShellUser;
  onSaved: (user: UserResponseDto) => void;
}

/** The signed-in user's own Change name form. It mounts per open, so it starts fresh. */
export function useEditProfileForm({ user, onSaved }: UseEditProfileFormOptions) {
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const canSubmit =
    firstName.trim() !== '' &&
    lastName.trim() !== '' &&
    (firstName.trim() !== user.firstName || lastName.trim() !== user.lastName);

  const onSubmit = useCallback(async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setErrorMessage(null);
    const res = await updateProfile({ firstName: firstName.trim(), lastName: lastName.trim() });
    setSubmitting(false);
    if (res.success && res.data) {
      onSaved(res.data);
    } else {
      setErrorMessage(res.error?.message ?? 'Failed to change name');
    }
  }, [canSubmit, firstName, lastName, onSaved]);

  const form: EditUserFormState = {
    mode: 'name',
    currentEmail: user.email,
    value: firstName,
    setValue: setFirstName,
    lastName,
    setLastName,
    isCurrentUser: true,
    canSubmit,
    submitting,
    errorMessage,
    onSubmit,
  };
  return form;
}
