import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { validAppId } from "../../../src/member-apps/rules";
import { SkillView } from "../../../src/skills/page-view";

export const metadata: Metadata = { title: "Skill | Slice OS" };

// One skill's page: what it tells an AI to do and the material it brings, under one slim bar
// (docs/skills.md). The shell says nothing about the skill, not even whether it exists: what the
// page shows comes only from what the signed-in person may open, which the browser loads and the
// server checks on every request.
export default async function SkillPage({ params }: { params: Promise<{ skillId: string }> }) {
  const { skillId } = await params;
  // A skill's ID follows the rules an app's does, from the same pool.
  if (!validAppId(skillId)) notFound();
  // No Slice OS header or footer here: the page fills the window, with one slim bar of its own
  // that leads back.
  return (
    <div className="workspace-shell build-stage-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <main id="main" className="workspace-main build-stage-main">
        <SkillView skillId={skillId} />
      </main>
    </div>
  );
}
