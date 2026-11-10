"use client";

import { SignedInNav } from "@/app/components/header/SignedInNav";
import { useLogout } from "@/lib/hooks/useLogout";

export default function SignedInNavContainer() {
  const onLogout = useLogout();

  return <SignedInNav onLogout={onLogout} />;
}
