"use client";

import { useEffect, useRef, useState } from "react";
import type { ApiResponse } from "@/lib/api/types/ApiResponse.type";
import type { EmailLinkState } from "@/app/components/auth/types";

/**
 * Uses a one-click link from an email (verify email, confirm a new email) as soon as the
 * page opens. Runs once: each link only works once, so a second call would fail.
 */
export function useEmailLink(
  token: string | null,
  use: (token: string) => Promise<ApiResponse<{ message: string }>>,
  workingMessage: string,
): EmailLinkState {
  const [state, setState] = useState<EmailLinkState>(
    token
      ? { status: "working", message: workingMessage }
      : { status: "failed", message: "This page needs the link from your email. Open the link again." },
  );
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    use(token).then((res) =>
      setState(
        res.success && res.data
          ? { status: "done", message: res.data.message }
          : { status: "failed", message: res.error?.message ?? "This link didn't work." },
      ),
    );
  }, [token, use]);

  return state;
}
