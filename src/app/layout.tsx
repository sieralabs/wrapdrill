import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WrapDrill — by SIERA Labs",
  description: "Run an outage drill on your tokenised-stock watchlist before you need one.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
