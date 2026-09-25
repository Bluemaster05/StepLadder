"use client";

import { useState, type FormEvent } from "react";
import { login } from "@/lib/api/auth.api";
import type { LoginFormState } from "@/app/components/auth/types";

/**
 * Form state and submit for the login page.
 */
export function useLogin(): LoginFormState {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await login(email, password);
      if (res.success) {
        window.location.href = "/dashboard";
      } else {
        setError(res.error?.message || "Login failed. Please check your credentials.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return {
    email,
    setEmail,
    password,
    setPassword,
    error,
    loading,
    handleSubmit,
  };
}
