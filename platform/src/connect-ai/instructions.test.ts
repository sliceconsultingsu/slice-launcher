import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { agentGuideUrl, agentInstructions, agentMessage, connectionAddress } from "./instructions";

const config = readFileSync(new URL("../../wrangler.jsonc", import.meta.url), "utf8");

describe("the address Slice gives people and their AI", () => {
  it("is the launcher's own address", () => {
    expect(connectionAddress).toBe("https://sliceos.app/mcp");
    expect(agentInstructions).toContain("https://sliceos.app/account");
    expect(agentInstructions).toContain(connectionAddress);
  });

  it("gives a person one line for their AI: where the steps are", () => {
    expect(agentMessage).toBe(
      `Help me connect you to Slice Consulting. Read this guide and walk me through it one step at a time: ${agentGuideUrl}`,
    );
    expect(agentMessage).not.toContain("\n");
    expect(agentGuideUrl).toMatch(/\/docs\/connect-your-ai\.md$/);
  });

  it("no longer names the retired address", () => {
    expect(agentInstructions).not.toContain("workers.dev");
  });

  it("matches the address the Worker is configured to send people to", () => {
    const origin = /"LAUNCHER_ORIGIN":\s*"([^"]+)"/.exec(config)?.[1];
    expect(connectionAddress).toBe(`${origin}/mcp`);
    expect(/"FORMER_HOSTS":\s*"([^"]*)"/.exec(config)?.[1]).toBe(
      "slice-launcher.ivan27chen.workers.dev",
    );
  });
});
