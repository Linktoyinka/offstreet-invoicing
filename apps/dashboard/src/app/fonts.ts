import { IBM_Plex_Mono, Mulish } from "next/font/google";

// next/font downloads these at build time and serves them from our own
// origin, so the dashboard makes no requests to Google at runtime.
export const mulish = Mulish({
  subsets: ["latin"],
  variable: "--font-mulish",
  display: "swap",
});

export const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
  display: "swap",
});
