"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useRegister } from "@/lib/hooks/useRegister";
import { RegisterView } from "@/app/components/auth";

function Register() {
  // A course invite email links here with the invited address filled in
  const form = useRegister(useSearchParams().get("email") ?? "");
  return <RegisterView form={form} />;
}

// useSearchParams needs a Suspense boundary, or the production build fails to prerender this page
export default function RegisterPage() {
  return (
    <Suspense>
      <Register />
    </Suspense>
  );
}
