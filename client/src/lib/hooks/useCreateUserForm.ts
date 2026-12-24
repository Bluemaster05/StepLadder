'use client';

import { useCallback, useState } from 'react';
import { createUser, type UserResponseDto } from '@/lib/api/users.api';
import {
  rolesForAccountType,
  type AccountType,
  type CreateUserFormState,
} from '@/app/components/users/types';

interface UseCreateUserFormOptions {
  onCreated: (user: UserResponseDto) => void;
  onClose: () => void;
}

/** Create User form. The form clears when it closes, so it opens empty next time. */
export function useCreateUserForm({ onCreated, onClose }: UseCreateUserFormOptions) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sendSetupLink, setSendSetupLink] = useState(true);
  const [accountType, setAccountType] = useState<AccountType>('TEACHER');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const reset = useCallback(() => {
    setFirstName('');
    setLastName('');
    setEmail('');
    setPassword('');
    setSendSetupLink(true);
    setAccountType('TEACHER');
    setErrorMessage(null);
  }, []);

  const close = useCallback(() => {
    reset();
    onClose();
  }, [reset, onClose]);

  const onSubmit = useCallback(async () => {
    if (!firstName.trim() || !lastName.trim()) {
      setErrorMessage('Enter a first and last name.');
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    const res = await createUser({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      // Left out, the server emails them a link to choose one
      ...(sendSetupLink ? {} : { password }),
      roles: rolesForAccountType(accountType),
    });
    setSubmitting(false);
    if (res.success && res.data) {
      reset();
      onCreated(res.data);
    } else {
      setErrorMessage(res.error?.message ?? 'Failed to create user');
    }
  }, [firstName, lastName, email, password, sendSetupLink, accountType, reset, onCreated]);

  const form: CreateUserFormState = {
    firstName,
    setFirstName,
    lastName,
    setLastName,
    email,
    setEmail,
    password,
    setPassword,
    sendSetupLink,
    setSendSetupLink,
    accountType,
    setAccountType,
    submitting,
    errorMessage,
    onSubmit,
  };
  return { form, close };
}
