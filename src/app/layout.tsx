import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EmberReach — Network-Aware Maps & Multimodal Place Intelligence",
  description:
    "Google Maps-style reachability isochrones + custom multimodal Places UI powered by Meta Muse Ember (muse-ember-1.0) on a $10 budget.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="overflow-hidden bg-[#f8f4f0] text-[#202124] antialiased">
        {children}
      </body>
    </html>
  );
}
