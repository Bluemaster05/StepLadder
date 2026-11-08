"use client";

import { logout } from "@/lib/api/auth.api";

/**
 * Logs out and returns to the landing page, the same way the app shell does.
 */
export function useLogout() {
  return async function handleLogout() {
    try {
      await logout();
    } catch { }
    // A full reload is needed: the landing page reads the auth cookies on the server
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/";
  };
}
