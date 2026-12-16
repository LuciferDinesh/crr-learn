import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CRR Learn — Sir C. R. Reddy College of Engineering LMS",
  description:
    "Institution-wide learning platform for Sir C. R. Reddy College of Engineering (Autonomous), Eluru, Andhra Pradesh.",
  icons: {
    icon: "/images/crr-logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[var(--crr-bg-canvas)] text-[var(--crr-text-primary)]">
        {children}
      </body>
    </html>
  );
}
