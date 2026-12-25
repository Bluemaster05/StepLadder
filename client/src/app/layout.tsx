import type { Metadata } from "next";
import { dmSans, hammersmithOne, ibmPlexMono, poppins } from "./fonts";
import { ThemeScript } from "./ThemeScript";
import ServerConnectionGate from "./ServerConnectionGate";
import SnackbarHost from "./SnackbarHost";
import "./globals.css";

export const metadata: Metadata = {
  title: "StepLadder",
  description: "StepLadder Learning Management System",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${poppins.variable} ${dmSans.variable} ${ibmPlexMono.variable} ${hammersmithOne.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      <body>
        <ServerConnectionGate>{children}</ServerConnectionGate>
        <SnackbarHost />
      </body>
    </html>
  );
}
