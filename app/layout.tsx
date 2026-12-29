import type { Metadata, Viewport } from "next";
import { EDITORIAL_DESIGN_PATH, editorialTokenStyle, readEditorialTokens } from "@/lib/design-tokens";
import "./globals.css";

const tokens = readEditorialTokens();

export const metadata: Metadata = {
  title: "Journal Pro",
  description: "Gather one day of context, then hand selected notes to Day One.",
  applicationName: "Journal Pro",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: tokens.colors.primary,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-design-skill="editorial" data-design-source={EDITORIAL_DESIGN_PATH}>
      <body>
        <style dangerouslySetInnerHTML={{ __html: editorialTokenStyle(tokens) }} />
        {children}
      </body>
    </html>
  );
}
