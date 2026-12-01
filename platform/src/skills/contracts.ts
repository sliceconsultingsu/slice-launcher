// What a skill looks like to its page and to a member's AI (docs/skills.md). Types only, so both
// the server and the page can use them.
import type { SkillGroup, SkillKind } from "./rules";

export type SkillSummary = {
  id: string;
  name: string;
  description: string;
  page: string;
  live: boolean;
};

/** One file of a skill, as its page and an AI are told of it. */
export type SkillListed = {
  path: string;
  group: SkillGroup;
  size: number;
  kind: SkillKind;
};

/** A skill as an AI reads it. */
export type SkillRead = {
  id: string;
  name: string;
  /** The version read. 0 before the first publish. */
  version: number;
  writtenBy: string;
  /** Slice OS's own sentence in front of what the skill's maker wrote. */
  notice: string;
  instructions: string;
  files: SkillListed[];
  contents: { path: string; text: string }[];
  pictures: { path: string; type: string; base64: string }[];
  /** Files asked for that this answer does not carry, each with what to do instead. */
  leftOut: {
    path: string;
    why: string;
    /** Where an AI that can run commands can fetch the file, once, within the minutes given. */
    download?: { address: string; minutes: number };
  }[];
  /** Whether a person saved this version by hand, and the files changed by hand since an AI last published. */
  byHand: boolean;
  changedByHand: string[];
  /** Files a person removed by hand since an AI last published. */
  removedByHand: string[];
};

/** A skill as its page shows it. */
export type SkillPage = Omit<
  SkillRead,
  "contents" | "pictures" | "leftOut" | "notice" | "writtenBy"
> & {
  description: string;
  role: "owner" | "editor" | "viewer" | null;
  canManage: boolean;
  /** Whether this person added the skill to their AI. */
  added: boolean;
  liveVersion: number | null;
  /** Told only to the skill's owners and editors. */
  previewVersion: number | null;
  /** When the version shown was published, and by whom. Empty before the first publish. */
  at: string;
  by: string;
};
