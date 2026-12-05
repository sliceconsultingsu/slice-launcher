import { describe, expect, it } from "vitest";
import type { StatusView } from "../ai-connections/status";
import { connectionAddress } from "./instructions";
import {
  TOUR_ADDRESS,
  TOUR_CLIENTS,
  TOUR_SEEN_KEY,
  TOUR_STEPS,
  isConnected,
  markTourSeen,
  offerTour,
  tourClient,
  tourSeen,
} from "./tour";

const status = (kind: StatusView["kind"]): StatusView => ({
  kind,
  label: kind === "connect" ? "Connect your AI" : "AI connected",
  detail: null,
  href: kind === "connect" ? "/connect-ai" : "/connect-ai#connected-apps",
});

function memory(initial: Record<string, string> = {}) {
  const kept = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    kept,
  };
}

describe("the walkthrough for connecting an AI", () => {
  it("has four steps in the order a person does them", () => {
    expect(TOUR_STEPS.map((step) => step.id)).toEqual(["choose", "add", "allow", "check"]);
  });

  it("gives each AI app three things to do and keeps the address out of all but one place", () => {
    expect(TOUR_CLIENTS.map((client) => client.name)).toEqual(["Claude", "ChatGPT", "Claude Code"]);
    for (const client of TOUR_CLIENTS) expect(client.todo).toHaveLength(3);
    // A person pastes the address from the copy field. Only the terminal command spells it out.
    const spelled = TOUR_CLIENTS.filter((client) =>
      client.todo.some((line) => line.includes(connectionAddress)),
    );
    expect(spelled.map((client) => client.id)).toEqual(["claude-code"]);
  });

  it("falls back to the first AI app for a name it does not know", () => {
    expect(tourClient("chatgpt").name).toBe("ChatGPT");
    expect(tourClient("something-else").name).toBe("Claude");
  });

  it("opens from one address", () => {
    expect(TOUR_ADDRESS).toBe("/connect-ai#walkthrough");
  });
});

describe("offering the walkthrough unasked", () => {
  it("is for someone with no AI connected, once per browser", () => {
    expect(offerTour(status("connect"), false)).toBe(true);
    expect(offerTour(status("connect"), true)).toBe(false);
  });

  it("is never for someone who has an AI connected", () => {
    for (const kind of ["active", "idle", "ending", "pending"] as const)
      expect(offerTour(status(kind), false)).toBe(false);
  });

  it("does not happen where connecting is switched off or could not be checked", () => {
    expect(offerTour(null, false)).toBe(false);
  });

  it("remembers in the browser that it was shown", () => {
    const storage = memory();
    expect(tourSeen(storage)).toBe(false);
    markTourSeen(storage);
    expect(storage.kept.get(TOUR_SEEN_KEY)).toBe("seen");
    expect(tourSeen(storage)).toBe(true);
  });

  it("counts a browser that keeps nothing as having seen it, so it never nags", () => {
    expect(tourSeen(null)).toBe(true);
    const refusing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(tourSeen(refusing)).toBe(true);
    expect(() => markTourSeen(refusing)).not.toThrow();
    expect(() => markTourSeen(null)).not.toThrow();
  });
});

describe("the last step", () => {
  it("says connected for any status but the one that asks to connect", () => {
    expect(isConnected(status("active"))).toBe(true);
    expect(isConnected(status("pending"))).toBe(true);
    expect(isConnected(status("connect"))).toBe(false);
    expect(isConnected(null)).toBe(false);
  });
});
