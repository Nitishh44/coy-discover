import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RoleSwipe | Fresher Job Discovery",
  description:
    "Swipe through fresher-ready tech roles, catch hidden experience requirements early, and track outreach from one workspace.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-[#fbf9f6] text-[#292725]">{children}</body>
    </html>
  );
}