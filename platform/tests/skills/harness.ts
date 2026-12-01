// Shared setup for tests of skills (docs/skills.md): a Slice admin and three active members in a
// real local database. Never used in production.
import { applyCommand, enroll } from "../../src/membership/domain";
import { Repository } from "../../src/membership/repository";

export const who = (name: string) => ({
  subject: `${name}-sub`,
  email: `${name}@example.test`,
  emailManaged: true,
});

/** "Owner" is a Slice admin; Ana, Max and Sam are active members. Member IDs are "<name>-member". */
export async function people(db: D1Database) {
  const repository = new Repository(db);
  const save = async (subject: string, command: unknown) => {
    const state = await repository.load();
    await repository.commit(
      state,
      applyCommand(state, subject, command, {
        id: crypto.randomUUID(),
        now: "2026-11-30T10:00:00Z",
      }),
    );
  };
  for (const name of ["owner", "ana", "max", "sam"]) {
    const state = await repository.load();
    const joined = enroll(state, who(name), { id: `${name}-member`, now: "2026-11-30T09:00:00Z" });
    if (joined.audit) await repository.commit(state, { ...joined, audit: joined.audit });
    if (name !== "owner")
      await save("owner-sub", {
        type: "member.update",
        id: `${name}-member`,
        status: "active",
        levelId: "member",
        allow: [],
        deny: [],
        owner: false,
      });
    await save(`${name}-sub`, {
      type: "profile.update",
      name: name[0].toUpperCase() + name.slice(1),
      title: "",
    });
  }
  return { repository, save };
}

/** The change that starts a skill. */
export const startSkill = (id: string, name = "Untitled Skill 1") => ({
  type: "memberapp.create",
  id,
  name,
  description: "A new, empty skill.",
  kind: "skill",
});
