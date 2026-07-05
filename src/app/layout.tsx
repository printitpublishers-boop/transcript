import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Campus Hub — Results Portal",
  description:
    "Multi-tenant academic management: results, transcripts, timetables, payments, e-library and more.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
