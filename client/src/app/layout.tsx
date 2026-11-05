import type { Metadata } from "next";
import { poppins, momoSignature, robotoMono } from "./fonts";
import { ThemeScript } from "./ThemeScript";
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
      className={`${poppins.variable} ${momoSignature.variable} ${robotoMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      <body>{children}</body>
    </html>
  );
}
