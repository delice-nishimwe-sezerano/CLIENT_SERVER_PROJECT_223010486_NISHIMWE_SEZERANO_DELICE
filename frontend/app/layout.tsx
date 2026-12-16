import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import SessionGuard from "@/components/SessionGuard";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Meeting Room Booking",
  description: "Professional meeting room scheduling for your team",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SessionGuard>{children}</SessionGuard>
      </body>
    </html>
  );
}
