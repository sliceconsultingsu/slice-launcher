import { env } from "cloudflare:workers";
import { identify } from "../membership/current";
import { Repository } from "../membership/repository";
import { apps } from "../lib/apps";
import { modules } from "./registry.generated";
import { createPlatform } from "./dispatch";
import { recordOpen } from "../usage/usage";

export function platform() {
  const dependencies = {
    catalog: apps,
    modules,
    verify: identify,
    loadState: () => new Repository(env.MEMBERSHIP_DB).load(),
    opened: (memberId: string, appId: string) => recordOpen(env.MEMBERSHIP_DB, memberId, appId),
  };
  return createPlatform(dependencies);
}
