"use client";

import { useEffect, useState } from "react";
import { getProfile } from "@/lib/api/auth.api";
import type { UserResponseDto } from "@/lib/api/users.api";
import { DEFAULT_USER_NAME } from "@/app/components/dashboard/types";
import { formatFirstName } from "@/lib/userName";

/** Sent with the saved profile when the signed-in user changes their name. */
export const PROFILE_UPDATED_EVENT = "profile-updated";

export function announceProfileUpdated(profile: UserResponseDto) {
  window.dispatchEvent(new CustomEvent<UserResponseDto>(PROFILE_UPDATED_EVENT, { detail: profile }));
}

/** The signed-in user's first name for a dashboard greeting; follows a change made in the sidebar. */
export function useGreetingName() {
  const [name, setName] = useState(DEFAULT_USER_NAME);

  useEffect(() => {
    let cancelled = false;
    getProfile()
      .then((res) => {
        if (!cancelled && res.success && res.data) setName(formatFirstName(res.data));
      })
      .catch(() => undefined);

    const handleUpdated = (e: Event) => {
      if (e instanceof CustomEvent) setName(formatFirstName(e.detail as UserResponseDto));
    };
    window.addEventListener(PROFILE_UPDATED_EVENT, handleUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener(PROFILE_UPDATED_EVENT, handleUpdated);
    };
  }, []);

  return name;
}
