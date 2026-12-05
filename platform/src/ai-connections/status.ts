// What the side bar says about the member's AI connections. Pure, so it runs in the browser.
import type { Connection, ConnectionsResponse } from "./contracts";

/** Where a person's AI connections are listed: at the top of the page about connecting an AI. */
export const CONNECTIONS_HREF = "/connect-ai#connected-apps";

export type StatusView = {
  kind: "connect" | "active" | "idle" | "ending" | "pending";
  label: string;
  detail: string | null;
  href: "/connect-ai" | typeof CONNECTIONS_HREF;
};

const MINUTE = 60_000;
const DAY = 86_400_000;
/** No use for this long counts as idle. */
const IDLE_AFTER = 7 * DAY;
/** Warn when the sign-in lapses within this long. */
const WARN_BEFORE = 3 * DAY;

export function relativeTime(iso: string, now: Date): string {
  const elapsed = Math.max(0, now.getTime() - Date.parse(iso));
  if (elapsed < MINUTE) return "just now";
  if (elapsed < 60 * MINUTE) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / (60 * MINUTE))} hr ago`;
  const count = Math.floor(elapsed / DAY);
  return `${count} ${count === 1 ? "day" : "days"} ago`;
}

const lastActivity = (connection: Connection) =>
  Date.parse(connection.lastUsedAt ?? connection.connectedAt);

export function connectionStatus(
  response: ConnectionsResponse | null,
  now: Date,
): StatusView | null {
  if (!response?.enabled) return null;
  if (response.connections.length === 0)
    return { kind: "connect", label: "Connect your AI", detail: null, href: "/connect-ai" };
  const current = now.getTime();
  const available = response.connections.filter((c) => Date.parse(c.lapsesAt) > current);
  if (!available.length)
    return { kind: "connect", label: "Reconnect your AI", detail: null, href: "/connect-ai" };

  // Prefer a client with a current token and an observed success over an untried approval.
  const working = available.filter(
    (c) => c.lastUsedAt && c.tokenExpiresAt && Date.parse(c.tokenExpiresAt) > current,
  );
  const latest = [...(working.length ? working : available)].sort(
    (a, b) => lastActivity(b) - lastActivity(a),
  )[0];
  const others = available.length - 1;
  const used = latest.lastUsedAt
    ? `used ${relativeTime(latest.lastUsedAt, now)}`
    : "awaiting first verified use";
  const detail = `${latest.name} · ${used}${others > 0 ? ` +${others}` : ""}`;
  const href = CONNECTIONS_HREF;
  if (latest.tokenExpiresAt && Date.parse(latest.tokenExpiresAt) <= current)
    return { kind: "ending", label: "AI token needs renewal", detail, href };
  const clientType = latest.hostedAI ? "AI" : "Client";
  if (!working.length) return { kind: "pending", label: `${clientType} authorized`, detail, href };
  const remaining =
    Math.min(Date.parse(latest.lapsesAt), Date.parse(latest.tokenExpiresAt!)) - current;
  if (remaining <= WARN_BEFORE) {
    const count = Math.max(1, Math.ceil(remaining / DAY));
    return {
      kind: "ending",
      label: `AI token expires in ${count} ${count === 1 ? "day" : "days"}`,
      detail,
      href,
    };
  }
  if (current - lastActivity(latest) >= IDLE_AFTER)
    return { kind: "idle", label: `${clientType} connected · idle`, detail, href };
  return { kind: "active", label: `${clientType} connected`, detail, href };
}
