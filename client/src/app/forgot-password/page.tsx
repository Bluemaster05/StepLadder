"use client";

import { useForgotPassword } from "@/lib/hooks/useForgotPassword";
import { ForgotPasswordView } from "@/app/components/auth";

export default function ForgotPasswordPage() {
  const form = useForgotPassword();
  return <ForgotPasswordView form={form} />;
}
