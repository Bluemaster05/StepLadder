"use client";

import { useLogin } from "@/lib/hooks/useLogin";
import { LoginView } from "@/app/components/auth";

export default function LoginPage() {
  const form = useLogin();

  return <LoginView form={form} />;
}
