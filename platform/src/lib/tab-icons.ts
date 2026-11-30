// The icon a browser shows on the tab, in bookmarks and on a phone's home screen: the orange slice
// from the Slice logo, on its own, because the whole logo cannot be read at 16px. The files are in
// platform/public and are made by scripts/make-tab-icon.py (docs/brand-assets.md).
import type { Metadata } from "next";

/** A browser asks for this address by itself wherever a page names no icon. */
export const FAVICON = "/favicon.ico";

export const TAB_ICONS = {
  icon: [
    { url: FAVICON, sizes: "16x16 32x32 48x48" },
    { url: "/brand/tab-icon-32.png", type: "image/png", sizes: "32x32" },
    { url: "/brand/tab-icon-192.png", type: "image/png", sizes: "192x192" },
  ],
  // A phone fills a clear background with black, so this one is on white.
  apple: [{ url: "/brand/tab-icon-apple.png", type: "image/png", sizes: "180x180" }],
} satisfies Metadata["icons"];
