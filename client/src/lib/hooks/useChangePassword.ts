"use client";

import { useCallback, useState } from "react";
import { changePassword } from "@/lib/api/auth.api";
import type { ChangePasswordFormState } from "@/app/components/settings/types";
import { MIN_PASSWORD_LENGTH } from "@/lib/passwordRules";

/** The settings page's Change password form: the current password, and the new one twice. */
export function useChangePassword(): ChangePasswordFormState {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  const onSubmit = useCallback(async () => {
    setError(null);
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    setSubmitting(true);
    const res = await changePassword(currentPassword, newPassword);
    setSubmitting(false);
    if (res.success && res.data) {
      setDoneMessage(res.data.message);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } else {
      setError(res.error?.message ?? "Could not change your password");
    }
  }, [currentPassword, newPassword, confirmPassword]);

  return {
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    submitting,
    error,
    doneMessage,
    onSubmit,
  };
}
