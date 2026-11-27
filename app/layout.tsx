import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Coy Discover | Meet your kind of people",
  description: "A thoughtful, swipe-based way to meet people and find a little connection.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
