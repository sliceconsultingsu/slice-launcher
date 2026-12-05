import { describe, expect, it } from "vitest";
import { connectionStatus, relativeTime } from "./status";
import type { Connection, ConnectionsResponse } from "./contracts";

const now = new Date("2026-11-05T12:00:00Z");
const minutes = (n: number) => new Date(now.getTime() - n * 60_000).toISOString();
const days = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();

function connection(overrides: Partial<Connection> = {}): Connection {
  return {
    id: "grant-1",
    hostedAI: true,
    name: "Claude",
    connectedAt: minutes(60 * 24 * 3),
    tokenExpiresAt: days(20),
    tokenIssuedAt: minutes(60 * 24 * 3),
    approvalDevice: null,
    lastUsedAt: minutes(5),
    lapsesAt: days(20),
    ...overrides,
  };
}
const response = (...connections: Connection[]): ConnectionsResponse => ({
  enabled: true,
  connections,
});

describe("connectionStatus", () => {
  it("null or disabled response hides status", () => {
    expect(connectionStatus(null, now)).toBeNull();
    expect(connectionStatus({ enabled: false, connections: [connection()] }, now)).toBeNull();
  });

  it("no connections shows Connect your AI", () => {
    expect(connectionStatus(response(), now)).toEqual({
      kind: "connect",
      label: "Connect your AI",
      detail: null,
      href: "/connect-ai",
    });
  });

  it("used within 7 days is active", () => {
    expect(connectionStatus(response(connection()), now)).toEqual({
      kind: "active",
      label: "AI connected",
      detail: "Claude · used 5 min ago",
      href: "/connect-ai#connected-apps",
    });
  });

  it("unused 7+ days is idle", () => {
    const status = connectionStatus(
      response(connection({ lastUsedAt: minutes(60 * 24 * 8) })),
      now,
    );
    expect(status?.kind).toBe("idle");
    expect(status?.label).toBe("AI connected · idle");
  });

  it("approval alone stays unverified", () => {
    const status = connectionStatus(
      response(connection({ lastUsedAt: null, connectedAt: minutes(60 * 24 * 9) })),
      now,
    );
    expect(status?.kind).toBe("pending");
    expect(status?.detail).toBe("Claude · awaiting first verified use");
  });

  it("requires renewal for expired access and reconnection for an expired grant", () => {
    expect(connectionStatus(response(connection({ tokenExpiresAt: days(-2) })), now)?.label).toBe(
      "AI token needs renewal",
    );
    expect(connectionStatus(response(connection({ lapsesAt: days(-1) })), now)?.label).toBe(
      "Reconnect your AI",
    );
    expect(
      connectionStatus(
        response(connection(), connection({ lastUsedAt: null, connectedAt: minutes(0) })),
        now,
      )?.kind,
    ).toBe("active");
  });

  it("preserves a custom client name without suggesting a hosted AI connected", () => {
    const view = connectionStatus(
      response(connection({ hostedAI: false, name: "Example publisher" })),
      now,
    );
    expect(view?.label).toBe("Client connected");
    expect(view?.detail).toContain("Example publisher");
  });

  it("shows the latest approval when several clients are still awaiting first use", () => {
    const recent = connection({ lastUsedAt: null, name: "New client", connectedAt: minutes(1) });
    const old = connection({ lastUsedAt: null, name: "Old client", connectedAt: days(-3) });
    expect(connectionStatus(response(old, recent), now)?.detail).toBe(
      "New client · awaiting first verified use +1",
    );
  });

  it("lapsing within 3 days warns", () => {
    expect(connectionStatus(response(connection({ lapsesAt: days(1.5) })), now)?.label).toBe(
      "AI token expires in 2 days",
    );
    expect(connectionStatus(response(connection({ lapsesAt: days(0.5) })), now)).toMatchObject({
      kind: "ending",
      label: "AI token expires in 1 day",
      href: "/connect-ai#connected-apps",
    });
  });

  it("several apps show the most recent plus count", () => {
    const status = connectionStatus(
      response(
        connection({ id: "a", name: "ChatGPT", lastUsedAt: minutes(90) }),
        connection({ id: "b", name: "Claude", lastUsedAt: minutes(5) }),
      ),
      now,
    );
    expect(status?.detail).toBe("Claude · used 5 min ago +1");
  });
});

describe("relativeTime", () => {
  it("describes recent times in words people use", () => {
    expect(relativeTime(minutes(0.5), now)).toBe("just now");
    expect(relativeTime(minutes(5), now)).toBe("5 min ago");
    expect(relativeTime(minutes(150), now)).toBe("2 hr ago");
    expect(relativeTime(minutes(60 * 24 * 3), now)).toBe("3 days ago");
    expect(relativeTime(minutes(60 * 24), now)).toBe("1 day ago");
  });
});
