import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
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
  title: "QG 3D des agents IA",
  description: "Quartier général 3D pour suivre une équipe d'agents, discuter avec chacun et voir leurs interactions.",
  applicationName: "QG 3D",
  // "default" keeps an opaque light status bar with dark text, above the page.
  appleWebApp: { capable: true, title: "QG 3D", statusBarStyle: "default" },
  // Next only emits the unprefixed "capable" tag; older iOS wants this one.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f6f1e7",
  // Android: the on-screen keyboard shrinks the page instead of covering the panels.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <head>
        {/* By hand: the app is behind auth, so the manifest must be fetched with cookies. */}
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>{children}</body>
    </html>
  );
}
