import type { Metadata } from "next";
import { PrivateHintBehavior } from "../src/lib/private-hint-behavior";
import "./globals.css";

export const metadata: Metadata = {
  title: "Slice Consulting | App Launcher",
  description: "Slice Consulting applications.",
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
