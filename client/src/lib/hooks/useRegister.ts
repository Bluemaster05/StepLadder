"use client";

import { useState, type FormEvent } from "react";
import { register, login } from "@/lib/api/auth.api";
import type { RegisterFormState } from "@/app/components/auth/types";
import { MIN_PASSWORD_LENGTH } from "@/lib/passwordRules";

/**
 * Form state and submit for the register page. `initialEmail` fills in the email from a
 * course invite's link (/register?email=...).
 */
export function useRegister(initialEmail = ""): RegisterFormState {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");

    if (!firstName.trim() || !lastName.trim()) {
      setError("Please enter your first and last name");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long`);
      return;
    }

    setLoading(true);

    try {
      const regRes = await register({ email, password, firstName, lastName });
      if (!regRes.success) {
        setError(regRes.error?.message || "Registration failed. Please try again.");
        return;
      }

      // Automatically log the user in upon successful account creation
      const loginRes = await login(email, password);
      if (loginRes.success) {
        window.location.href = "/dashboard";
      } else if (loginRes.error?.code === "403") {
        // The email has to be verified first
        setVerifyMessage(loginRes.error.message);
      } else {
        window.location.href = "/login";
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong during registration");
    } finally {
      setLoading(false);
    }
  }

  return {
    firstName,
    setFirstName,
    lastName,
    setLastName,
    email,
    setEmail,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    error,
    verifyMessage,
    loading,
    handleSubmit,
  };
}
