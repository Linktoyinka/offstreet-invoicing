import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { TRPCReactProvider } from "@/trpc/client";
import { mulish, plexMono } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Offstreet Invoicing",
    template: "%s | Offstreet Invoicing",
  },
  description: "Department invoicing from the permit list.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#008553",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-CA" className={`${mulish.variable} ${plexMono.variable}`}>
      <body className="font-sans text-sm">
        <TRPCReactProvider>{children}</TRPCReactProvider>
      </body>
    </html>
  );
}
