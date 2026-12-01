import { env } from "cloudflare:workers";
import { skillsService } from "../../../../src/member-apps/runtime";
import { ticketRequest } from "../../../../src/skills/routes";

// One file of a skill, fetched from a one-time download address by an AI at a terminal. See
// src/skills/downloads.ts.
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  return ticketRequest((await params).token, {
    skills: skillsService(request, env as Parameters<typeof skillsService>[1]),
  });
}
