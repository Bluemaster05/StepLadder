"use client";

import { useServerInsertedHTML } from "next/navigation";

export function ThemeScript() {
  let isInserted = false;

  useServerInsertedHTML(() => {
    if (isInserted) return null;
    isInserted = true;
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
