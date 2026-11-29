import type { Metadata, Viewport } from "next";
import { Inter, Newsreader } from "next/font/google";

import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const newsreader = Newsreader({ subsets: ["latin"], variable: "--font-newsreader", display: "swap", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: { default: "Flowstate", template: "%s · Flowstate" },
  description: "Rota and carer coordination for home-care providers.",
  appleWebApp: { title: "Flowstate", statusBarStyle: "black-translucent" },
};

/** The phone's status bar matches the dark top bar. */
export const viewport: Viewport = { themeColor: "#121110" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${newsreader.variable}`}>
      <body className="bg-canvas font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
