import { Poppins, Momo_Signature, Roboto_Mono } from "next/font/google";

export const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-body",
  fallback: ["Roboto", "sans-serif"],
});

export const momoSignature = Momo_Signature({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-logo",
  fallback: ["Roboto", "sans-serif"],
});

export const robotoMono = Roboto_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  fallback: ["monospace"],
});
