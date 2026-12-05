import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { SlipDrawer, SlipProvider } from "@/components/slip.tsx";

export const metadata: Metadata = { title: "Matchday", description: "Personal football prediction model" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;800&family=Barlow:wght@400;600&display=swap" rel="stylesheet" />
        <style>{`:root{--font-display:"Barlow Condensed";--font-body:"Barlow"}`}</style>
      </head>
      <body>
        <SlipProvider>
          <header className="top">
            <div className="wrap">
              <Link href="/" className="brand">Matchday</Link>
              <nav><Link href="/">Fixtures</Link><Link href="/tracker">Track record</Link></nav>
            </div>
          </header>
          <main className="wrap" style={{ paddingBottom: 96 }}>{children}</main>
          <SlipDrawer />
        </SlipProvider>
      </body>
    </html>
  );
}
