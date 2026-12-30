"use client";

import { useState, type FormEvent } from "react";
import { resetPassword } from "@/lib/api/auth.api";
import type { ResetPasswordFormState } from "@/app/components/auth/types";
import { MIN_PASSWORD_LENGTH } from "@/lib/passwordRules";

/**
 * Choosing a password from an emailed link. `token` is from the link; `welcome` says it
 * came from a new account's welcome email rather than "forgot password".
 */
export function useResetPassword(token: string | null, welcome: boolean): ResetPasswordFormState {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!token) return;
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long`);
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    setLoading(true);
    const res = await resetPassword(token, password);
    setLoading(false);
    if (res.success && res.data) {
      setDoneMessage(res.data.message);
    } else {
      setError(res.error?.message ?? "Could not set your password");
    }
  }

  return {
    welcome,
    missingToken: !token,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    error,
    doneMessage,
    loading,
    handleSubmit,
  };
}
