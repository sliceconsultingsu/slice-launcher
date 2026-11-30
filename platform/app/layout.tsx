import type { Metadata } from "next";
import { PrivateHintBehavior } from "../src/lib/private-hint-behavior";
import "./globals.css";
import { TAB_ICONS } from "../src/lib/tab-icons";

export const metadata: Metadata = {
  title: "Slice OS",
  description: "Slice Consulting applications.",
  icons: TAB_ICONS,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <PrivateHintBehavior />
      </body>
    </html>
  );
}
