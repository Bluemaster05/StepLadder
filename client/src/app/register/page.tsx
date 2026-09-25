"use client";

import { useRegister } from "@/lib/hooks/useRegister";
import { RegisterView } from "@/app/components/auth";

export default function RegisterPage() {
  const form = useRegister();

  return <RegisterView form={form} />;
}
