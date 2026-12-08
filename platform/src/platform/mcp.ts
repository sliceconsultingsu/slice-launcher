import {
  fromJsonSchema,
  McpServer,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/server/validators/cf-worker";
import { z } from "zod";
import { MembershipError } from "../membership/contracts";
import type { State, Identity } from "../membership/contracts";
import { errorResponse } from "../membership/api";
import { MAX_PUBLISH_REQUEST_BYTES, registerMemberAppTools } from "../member-apps/tools";
import { registerSkillTools } from "../skills/tools";
import { registerHistoryTool } from "../history/tool";
import { registerProfileTools } from "../membership/profile-tool";
import { authorizeApp, authorizeMember } from "./access";
import { serverInstructions } from "./mcp-instructions";
import type { AppDescriptor, AppTool } from "./contracts";
import type { PlatformDependencies } from "./dispatch";

const MAX_REQUEST_BYTES = 16384;
const MAX_RESULT_BYTES = 65536;

function privateResponse(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "private, no-store");
  headers.set("Vary", "Origin, Authorization, Cookie");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(response.body, { status: response.status, headers });
}
function toolResult(value: Record<string, unknown>) {
  const text = JSON.stringify(value);
  if (new TextEncoder().encode(text).byteLength > MAX_RESULT_BYTES)
    throw new Error("Tool result exceeds platform limit");
  return { content: [{ type: "text" as const, text }], structuredContent: value };
}
function canUse(state: State, identity: Identity, app: AppDescriptor, tool?: AppTool) {
  try {
    const context = authorizeApp(state, identity, app);
    if (tool) context.requirePermission(tool.permission);
    return true;
  } catch (error) {
    if (error instanceof MembershipError && error.status === 403) return false;
    throw error;
  }
}
function registeredTools(dependencies: PlatformDependencies) {
  const entries: { app: AppDescriptor; tool: AppTool; name: string }[] = [];
  const names = new Set<string>();
  for (const app of dependencies.catalog) {
    for (const tool of dependencies.modules.get(app.id)?.tools ?? []) {
      const name = `${app.id}__${tool.name}`;
      if (
        !/^[a-z][a-z0-9_]{0,63}$/.test(tool.name) ||
        name.length > 128 ||
        names.has(name) ||
        !tool.description.trim() ||
        tool.description.length > 1000 ||
        typeof tool.readOnly !== "boolean" ||
        !app.permissions.some((p) => p.id === tool.permission)
      )
        throw new Error("Invalid platform tool registration");
      names.add(name);
      entries.push({ app, tool, name });
      if (entries.length > 100) throw new Error("Platform tool limit exceeded");
    }
  }
  return entries;
}

/** One stateless server per request: no shared sessions, credentials or permission snapshots. */
export function createMcpAdapter(dependencies: PlatformDependencies) {
  return async (request: Request): Promise<Response> => {
    let server: McpServer | undefined;
    try {
      // The Worker's OAuth layer has already checked the pass; this supplies the member it names.
      const identity = await dependencies.verify(request);
      const state = await dependencies.loadState();
      authorizeMember(state, identity);
      const origin = request.headers.get("origin");
      if (
        (origin !== null && origin !== new URL(request.url).origin) ||
        request.headers.get("sec-fetch-site") === "cross-site"
      )
        throw new MembershipError(403, "Cross-origin MCP requests are not allowed.");
      if (request.method !== "POST")
        return privateResponse(new Response(null, { status: 405, headers: { Allow: "POST" } }));
      server = new McpServer(
        { name: "slice-platform", version: "1.0.0" },
        {
          jsonSchemaValidator: new CfWorkerJsonSchemaValidator(),
          // Read by the AI app when it connects: where to start for anything about Slice.
          instructions: serverInstructions(state),
        },
      );
      // Always available to active members, even with an empty application catalog.
      server.registerTool(
        "slice_apps",
        {
          description:
            "List Slice applications you can currently access. App tools require separately granted actions.",
          inputSchema: z.object({}).strict(),
          annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        },
        async () => {
          try {
            const current = await dependencies.loadState();
            authorizeMember(current, identity);
            return toolResult({
              apps: dependencies.catalog
                .filter((app) => dependencies.modules.has(app.id) && canUse(current, identity, app))
                .map(({ id, name, description }) => ({ id, name, description })),
            });
          } catch {
            return {
              isError: true,
              content: [
                {
                  type: "text",
                  text: "Application discovery is unavailable. Check your membership and try again.",
                },
              ],
            };
          }
        },
      );
      // The tools a builder's AI uses to create and publish the member's own apps.
      if (dependencies.memberApps)
        registerMemberAppTools(server, dependencies.memberApps, identity);
      // The tools an AI uses to read a skill its person added, and to write the person's own.
      if (dependencies.skills) registerSkillTools(server, dependencies.skills, identity);
      // Slice's own history, for an AI answering a question or following a skill that needs it.
      if (dependencies.history)
        registerHistoryTool(server, dependencies.history, identity, dependencies.loadState);
      // A member's own profile: their AI can read it and add experience to it.
      if (dependencies.profiles) registerProfileTools(server, dependencies.profiles, identity);
      for (const { app, tool, name } of registeredTools(dependencies)) {
        if (!canUse(state, identity, app, tool)) continue;
        server.registerTool(
          name,
          {
            description: tool.description,
            inputSchema: tool.inputSchema,
            annotations: {
              readOnlyHint: tool.readOnly,
              destructiveHint: !tool.readOnly,
              // App implementations may contact external systems; do not promise isolation.
              openWorldHint: true,
            },
          },
          async (input) => {
            try {
              // Recheck immediately before dispatch, including revocation after discovery.
              const context = authorizeApp(await dependencies.loadState(), identity, app);
              context.requirePermission(tool.permission);
              return toolResult(await tool.execute(input, context));
            } catch (error) {
              return {
                isError: true,
                content: [
                  {
                    type: "text",
                    text:
                      error instanceof MembershipError && error.status === 403
                        ? "You no longer have permission to run this tool."
                        : "The tool could not complete. Check the input or contact the app owner.",
                  },
                ],
              };
            }
          },
        );
      }
      // Tools that member apps offer (src/member-apps/app-tools.ts). The launcher decides who
      // is offered each one; the app's own server code answers it.
      const memberApps = dependencies.memberApps;
      for (const offered of (await memberApps?.offeredTools(state, identity)) ?? []) {
        server.registerTool(
          offered.name,
          {
            description: offered.description,
            // The input description is the app's own, cleaned when it was published.
            inputSchema: fromJsonSchema(offered.tool.input, new CfWorkerJsonSchemaValidator()),
            annotations: {
              readOnlyHint: offered.tool.readOnly,
              destructiveHint: !offered.tool.readOnly,
              // An app's server code can reach only its own database and Slice's history.
              openWorldHint: false,
            },
          },
          async (input) => {
            try {
              // Membership, access, the admin's OK and the power are all checked again there.
              return toolResult(
                await memberApps!.callTool(identity, offered.appId, offered.tool.name, input),
              );
            } catch (error) {
              return {
                isError: true,
                content: [
                  {
                    type: "text",
                    text:
                      error instanceof MembershipError
                        ? error.message
                        : "The tool could not complete. Try again in a moment.",
                  },
                ],
              };
            }
          },
        );
      }
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
        // A publish carries an app's files, so it is far larger than any other call.
        maxRequestBodySize: dependencies.memberApps ? MAX_PUBLISH_REQUEST_BYTES : MAX_REQUEST_BYTES,
      });
      await server.connect(transport);
      return privateResponse(await transport.handleRequest(request));
    } catch (error) {
      return privateResponse(errorResponse(error));
    } finally {
      // JSON-only requests are complete before handleRequest resolves; no SSE lifetime to retain.
      await server?.close();
    }
  };
}
