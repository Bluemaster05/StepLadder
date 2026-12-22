"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { verifyEmail } from "@/lib/api/auth.api";
import { useEmailLink } from "@/lib/hooks/useEmailLink";
import { EmailLinkView } from "@/app/components/auth";

// Reached from the link in a verification email: /verify-email?token=...
function VerifyEmail() {
  const state = useEmailLink(useSearchParams().get("token"), verifyEmail, "Verifying your email...");
  return (
    <EmailLinkView
      title="Verify email"
      state={state}
      continueHref="/dashboard"
      continueLabel="Go to StepLadder"
    />
  );
}

// useSearchParams needs a Suspense boundary, or the production build fails to prerender this page
export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmail />
    </Suspense>
  );
}
