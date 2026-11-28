import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppHeader } from "@/components/app-header";
import { Sidebar } from "@/components/sidebar";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin", "cyrillic"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Transparency Gap AI — Ил тод байдлын хяналт",
  description: "Монгол Улсын төрийн байгууллагын ил тод байдлын шаардлагын ажиглалтын платформ.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="mn" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        <div className="app-frame">
          <Sidebar />
          <div className="main-column">
            <AppHeader />
            <main className="page-content">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
