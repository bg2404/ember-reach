import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EmberReach — Network-Aware Reachability & Multimodal Place Intelligence",
  description:
    "Open isochrone reachability + custom multimodal Places UI powered by Meta Muse Ember (muse-ember-1.0) on a $10 budget.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="overflow-hidden bg-[#090c12] text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
