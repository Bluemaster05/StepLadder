import { DM_Sans, Hammersmith_One, IBM_Plex_Mono, Poppins } from "next/font/google";

export const poppins = Poppins({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-heading",
  fallback: ["sans-serif"],
});

export const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-body",
  fallback: ["sans-serif"],
});

export const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  fallback: ["monospace"],
});

export const hammersmithOne = Hammersmith_One({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-wordmark",
  fallback: ["sans-serif"],
});
