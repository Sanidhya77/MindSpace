import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MindSpace — Save it now. Find it later.",
  description:
    "Personal capture inbox for screenshots, links, and notes shared from Android and retrieved on Windows.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh antialiased selection:bg-[#C84B31]/20 selection:text-[var(--ink-primary)]">
        {children}
      </body>
    </html>
  );
}
