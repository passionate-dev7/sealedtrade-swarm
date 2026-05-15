import type { Metadata } from "next";
import { JetBrains_Mono } from "next/font/google";
import { Providers } from "./providers";
import "./globals.css";

const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "SealedTrade Swarm",
  description: "Multi-agent sealed inference trading terminal",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={mono.variable}>
      <body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased font-mono">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
