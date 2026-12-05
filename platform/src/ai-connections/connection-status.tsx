"use client";
import { useEffect, useState } from "react";
import type { ConnectionsResponse } from "./contracts";
import { connectionStatus, type StatusView } from "./status";

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

function isConnectionsResponse(value: unknown): value is ConnectionsResponse {
  const data = value as ConnectionsResponse | null;
  return typeof data?.enabled === "boolean" && Array.isArray(data.connections);
}

/**
 * The status for the side bar, or null whenever it cannot be shown: disabled, signed out,
 * not an active member, a failed or slow request, or an unexpected body. The header must
 * never wait on or break because of this.
 */
export async function loadConnectionStatus(
  fetcher: Fetch,
  now: () => Date,
  timeoutMs = 10_000,
): Promise<StatusView | null> {
  try {
    const response = await fetcher("/api/membership/connections", {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    return isConnectionsResponse(data) ? connectionStatus(data, now()) : null;
  } catch {
    return null;
  }
}

export function ConnectionStatusView({
  view,
  current = false,
}: {
  view: StatusView | null;
  /** Whether the page being shown is the one about connecting an AI, which this leads to. */
  current?: boolean;
}) {
  if (!view) return null;
  return (
    <a
      className="connection-status"
      data-kind={view.kind}
      href={view.href}
      aria-current={current ? "page" : undefined}
      aria-label={view.detail ? `${view.label}: ${view.detail}` : view.label}
    >
      <span className="connection-dot" aria-hidden="true" />
      <span className="connection-label">{view.label}</span>
      {view.detail && <span className="connection-detail">{view.detail}</span>}
    </a>
  );
}

export function ConnectionStatus({ current = false }: { current?: boolean }) {
  const [view, setView] = useState<StatusView | null>(null);
  useEffect(() => {
    let active = true;
    let loading = false;
    async function refresh() {
      if (loading || document.hidden) return;
      loading = true;
      const next = await loadConnectionStatus(
        (input, init) => fetch(input, init),
        () => new Date(),
      );
      if (active) setView(next);
      loading = false;
    }
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("slice-connections-changed", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("slice-connections-changed", refresh);
    };
  }, []);
  return <ConnectionStatusView view={view} current={current} />;
}
