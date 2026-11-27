import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Meridian Stays — Discover & Book Your Perfect Hotel", template: "%s | Meridian Stays" },
  description: "Book hotels across India with verified stays, transparent pricing, and no hidden charges. Discover luxury, boutique, and budget hotels.",
  keywords: ["hotel booking", "India hotels", "luxury hotels", "book hotel online"],
  openGraph: { type: "website", siteName: "Meridian Stays", locale: "en_IN" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body>{children}</body>
    </html>
  );
}
