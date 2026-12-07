// Slice's Worker entry. vinext serves every page and API; the Slice OAuth provider sits in front
// of it to serve AI sign-in (/mcp, /oauth/*, /.well-known/oauth-*), which accepts only
// Slice-issued passes. Everything else reaches vinext unchanged.
import { WorkerEntrypoint } from "cloudflare:workers";
import vinext from "vinext/server/fetch-handler";
import { createSliceWorker } from "../src/ai-connections/oauth";
import { apps } from "../src/lib/apps";
import {
  memberAppRequest,
  memberAppsService,
  serverDetector,
  serverHistory,
  serverModel,
  skillsService,
} from "../src/member-apps/runtime";
import { Repository } from "../src/membership/repository";
import { createMcpAdapter } from "../src/platform/mcp";
import { answerHistory } from "../src/history/history";
import { notServed, parseHidden, parseMoved, staying } from "../src/platform/moved";
import { modules } from "../src/platform/registry.generated";

export default createSliceWorker<CloudflareEnv>({
  defaultHandler: {
    fetch: (request, env, ctx) => vinext.fetch(request, env, ctx),
  },
  // The same adapter the platform used before, with the identity taken from the grant instead of
  // a browser session. It reloads current membership on every request.
  mcp: (request, identity, env) =>
    createMcpAdapter({
      // An app that has moved offers its tools from the member app that replaced it, and one
      // that is switched off offers none.
      catalog: staying(apps, notServed(parseMoved(env.MOVED_APPS), parseHidden(env.HIDDEN_APPS))),
      modules,
      verify: async () => identity,
      loadState: () => new Repository(env.MEMBERSHIP_DB).load(),
      memberApps: memberAppsService(request, env),
      skills: skillsService(request, env),
      history: (ask, reader) => answerHistory(env.MEMBERSHIP_DB, ask, reader),
      profiles: new Repository(env.MEMBERSHIP_DB),
    })(request),
  // Member apps live at their own addresses under the launcher's (docs/member-apps.md).
  memberApp: (request, env, appId) => memberAppRequest(request, env, appId),
  // Passes are issued and renewed only for people who are active members at that moment.
  loadState: (env) => new Repository(env.MEMBERSHIP_DB).load(),
});

/**
 * Slice's history for a member app's server code (docs/history.md). No address leads here: it
 * is reached only through a service binding, and the one Worker bound to it is the outbound
 * Worker that every call from an app's code goes to (platform/outbound). `asking` is what the
 * launcher said when it handed the request to the app: which app, and for which member.
 */
export class AppHistory extends WorkerEntrypoint<CloudflareEnv> {
  history(asking: unknown, path: string, search: string) {
    return serverHistory(this.env, asking, path, search);
  }

  /** A chosen app's question for the outside model (docs/models.md), with its answer. */
  model(asking: unknown, body: unknown) {
    return serverModel(this.env, asking, body);
  }

  /** A listed app's text for Slice's detector (docs/detector.md), with its answer. */
  detector(asking: unknown, body: unknown) {
    return serverDetector(this.env, asking, body);
  }
}
