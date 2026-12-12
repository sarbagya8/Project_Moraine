import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope/index.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./globals.css";
import "./field.css";
import "./operations.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  title: {
    default: "MORAINE | Trekker Safety & Emergency Response",
    template: "%s | MORAINE",
  },
  description:
    "MORAINE connects trekkers, safety devices, phone location, and responders when an expedition needs support.",
  applicationName: "MORAINE",
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "MORAINE | Trekker Safety & Emergency Response",
    description:
      "A trekker safety platform for available device telemetry, location, SOS, and responder coordination.",
    type: "website",
    siteName: "MORAINE",
    images: [
      {
        url: "/moraine.jpg",
        width: 1200,
        height: 630,
        alt: "MORAINE trekker safety and emergency response platform",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "MORAINE | Trekker Safety & Emergency Response",
    description:
      "A trekker safety platform connecting expedition signals, SOS, location, and responders.",
    images: ["/moraine.jpg"],
  },
  icons: { icon: "/mark.svg", apple: "/icon-192.png" },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0c2624",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
