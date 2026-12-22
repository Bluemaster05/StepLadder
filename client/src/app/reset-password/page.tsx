"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useResetPassword } from "@/lib/hooks/useResetPassword";
import { ResetPasswordView } from "@/app/components/auth";

// Reached from the link in a reset or welcome email: /reset-password?token=...
function ResetPassword() {
  const searchParams = useSearchParams();
  const form = useResetPassword(searchParams.get("token"), searchParams.get("welcome") === "1");
  return <ResetPasswordView form={form} />;
}

// useSearchParams needs a Suspense boundary, or the production build fails to prerender this page
export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPassword />
    </Suspense>
  );
}
