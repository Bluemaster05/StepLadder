"use client";

import { logout } from "@/lib/api/auth.api";
import { SERVER_UNREACHABLE_MESSAGE } from "@/lib/api/errorMessage";
import { notifyError } from "@/lib/notifications";

/**
 * Logs out and returns to the landing page. If the API couldn't end the session the user is
 * told, rather than shown a signed-out page on a computer that is still signed in.
 */
export function useLogout() {
  return async function handleLogout() {
    const failure = await logout().then(
      (res) => res.error,
      () => ({ message: SERVER_UNREACHABLE_MESSAGE, code: "0" })
    );
    // 401 means the session had already ended
    if (failure && failure.code !== "401") {
      notifyError("You are still signed in.", { key: "logout", details: [failure.message] });
      return;
    }
    // A full reload is needed: the landing page reads the auth cookies on the server
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/";
  };
}
