import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Navbar } from "@/components/layout/Navbar";
import "./globals.css";

export const metadata: Metadata = {
  title: "BriefReady — Evidence-First Requirement Intelligence",
  description:
    "Turn client project requests into structured, evidence-backed project briefs, clarification questions, and deliverables checklists.",
  icons: {
    icon: [
      { url: "/brand/logo-icon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/brand/logo-icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[#F8FAFC] font-sans text-[#1E293B]">
        <Navbar />
        <main className="flex-1">{children}</main>
        <footer className="border-t border-[#E2E8F0] bg-white py-5">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6">
            <BrandLogo variant="full" size="sm" />
            <p className="text-center text-xs text-[#64748B] sm:text-right">
              Evidence-first requirement analysis. Review generated outputs
              before finalizing project scope.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
