"use client";

import { useRef } from "react";
import { useServerInsertedHTML } from "next/navigation";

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
            } catch (e) {}
          `,
        }}
      />
    );
  });

  return null;
}
