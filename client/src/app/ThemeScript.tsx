"use client";

import { useRef } from "react";
import { useServerInsertedHTML } from "next/navigation";
import { ACCENT_STORAGE_KEY } from "@/lib/accentColors";

export function ThemeScript() {
  const isInserted = useRef(false);

  useServerInsertedHTML(() => {
    if (isInserted.current) return null;
    isInserted.current = true;
    return (
      <script
        dangerouslySetInnerHTML={{
          __html: `
            try {
              const storedTheme = localStorage.getItem('theme');
              if (storedTheme) {
                document.documentElement.setAttribute('data-theme', storedTheme);
              } else {
                document.documentElement.setAttribute('data-theme', 'dark');
              }
              const storedAccent = localStorage.getItem('${ACCENT_STORAGE_KEY}');
              if (storedAccent) document.documentElement.setAttribute('data-accent', storedAccent);
            } catch (e) {}
          `,
        }}
      />
    );
  });

  return null;
}
