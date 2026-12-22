"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { confirmEmailChange } from "@/lib/api/auth.api";
import { useEmailLink } from "@/lib/hooks/useEmailLink";
import { EmailLinkView } from "@/app/components/auth";

// Reached from the link sent to a new address: /confirm-email?token=...
function ConfirmEmail() {
  const state = useEmailLink(
    useSearchParams().get("token"),
    confirmEmailChange,
    "Changing your email...",
  );
  return (
    <EmailLinkView
      title="Confirm new email"
      state={state}
      continueHref="/settings"
      continueLabel="Go to settings"
    />
  );
}

// useSearchParams needs a Suspense boundary, or the production build fails to prerender this page
export default function ConfirmEmailPage() {
  return (
    <Suspense>
      <ConfirmEmail />
    </Suspense>
  );
}
