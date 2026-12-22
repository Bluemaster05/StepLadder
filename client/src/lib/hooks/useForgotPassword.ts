"use client";

import { useState, type FormEvent } from "react";
import { requestPasswordReset } from "@/lib/api/auth.api";
import type { ForgotPasswordFormState } from "@/app/components/auth/types";

/** Form state and submit for the forgot-password page. */
export function useForgotPassword(): ForgotPasswordFormState {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const res = await requestPasswordReset(email.trim());
    setLoading(false);
    if (res.success && res.data) {
      setSentMessage(res.data.message);
    } else {
      setError(res.error?.message ?? "Could not send a reset link");
    }
  }

  return { email, setEmail, error, sentMessage, loading, handleSubmit };
}
