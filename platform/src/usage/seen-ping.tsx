"use client";
import { useEffect } from "react";
import { IDLE_AFTER, SEEN_EVERY, TOUCHES } from "./usage";

/**
 * Tells Slice that a built-in app is still in use, so the time a person spends in it can be
 * counted on their own overview: every SEEN_EVERY seconds while the page is showing and they
 * have touched it lately, and once more when the page is put away. It shows nothing. A member
 * app's page does the same with the script in ./usage.ts.
 */
export function SeenPing({ appId }: { appId: string }) {
  useEffect(() => {
    let touched = Date.now();
    const touch = () => {
      touched = Date.now();
    };
    const lately = () => Date.now() - touched < IDLE_AFTER * 1000;
    const tell = () =>
      void fetch("/api/usage", {
        method: "POST",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ app: appId }),
      }).catch(() => {});
    const changed = () => {
      if (document.visibilityState === "hidden" && lately()) tell();
      else touch();
    };
    for (const type of TOUCHES)
      window.addEventListener(type, touch, { passive: true, capture: true });
    document.addEventListener("visibilitychange", changed);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && lately()) tell();
    }, SEEN_EVERY * 1000);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", changed);
      for (const type of TOUCHES) window.removeEventListener(type, touch, { capture: true });
    };
  }, [appId]);
  return null;
}
