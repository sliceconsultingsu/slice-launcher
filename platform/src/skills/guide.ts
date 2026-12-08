// What slice_skill_guide hands a member's AI (docs/skills.md): how to help someone write a skill,
// what a skill can and cannot be, and a small starter skill. The limits come from the code, so the
// guide cannot drift from what Slice OS accepts.
import { megabytes } from "../member-apps/publish";
import {
  ALLOWED_TYPES,
  MAX_INSTRUCTIONS,
  MAX_FILE_BYTES,
  MAX_PUBLISH_BYTES,
  MAX_SKILL_FILES,
  MAX_TEXT_BYTES,
  MAX_VERSION_BYTES,
  SKILL_LIMIT,
} from "./rules";

const GUIDE = `# Writing a skill on Slice OS

A skill is a folder of files that another person's AI reads before doing a kind of work: instructions, the rules and background they rely on, worked examples, and pictures. The work itself happens wherever that person is working. Slice OS stores the skill, shows it on a page, shares it, and hands it to an AI.

The person you are helping probably has never written one. Your job is to get what they know out of their head and onto the page, in a form an AI can follow.

## What a skill is, and is not

- Nothing in a skill runs, on Slice OS or anywhere else. It is text and pictures. There is no server code, no database and no tools of its own.
- File types: ${ALLOWED_TYPES}. No scripts. A document, such as a slide template, is kept and handed over as it is. An AI that reads the skill is given an address to fetch it from, or asks its person to attach it. Say in the instructions what the document is for, and add pictures of its layouts, because an AI cannot look inside one the way it looks at a picture.
- Limits: ${MAX_SKILL_FILES} files, ${megabytes(MAX_TEXT_BYTES)} a text file, ${megabytes(MAX_FILE_BYTES)} a picture or document, ${megabytes(MAX_VERSION_BYTES)} in all. The instructions can be up to ${MAX_INSTRUCTIONS.toLocaleString("en-US")} characters. One call carries up to ${megabytes(MAX_PUBLISH_BYTES)} in one slice_skill_publish; more goes through slice_skill_upload.
- A skill does not need to carry Slice's own records. An AI reading it can call slice_history for who was a member in which year, who held which office, and which clients and teams Slice had each semester. Tell the AI in the instructions to call it, and keep in the skill only what that tool does not have.
- A member can have ${SKILL_LIMIT} skills at a time.

## How to work with the person

One question at a time, in plain words. Before you write anything, find out:

1. what the skill should make an AI good at, in one sentence;
2. who will use it, and for what kind of work;
3. what a good result looks like. Ask for a real one they are proud of;
4. what a bad one looks like, and the mistakes they keep correcting.

Ask for real examples. A rule with an example beside it is followed; a rule alone is guessed at.

Examples must not contain a client's name, figures or anything confidential: a shared skill is read by other people and by their AI. Ask the person to remove or replace such details, and do it yourself where you can see them.

## How to lay it out

- **SKILL.md** is required. It starts with three lines of front matter and then the instructions:

  \`\`\`
  ---
  name: The skill's name
  description: One line on what it helps an AI do
  ---
  \`\`\`

  Keep the instructions short: what to do, in order, and when to read which other file. An AI reads these first and every time.
- **references/** holds the detail: rules, definitions, checklists, background. One subject a file.
- **examples/** holds worked examples: a good result, or a bad one beside its correction.
- **media/** holds pictures: layouts, a finished page, a logo.

Name every file the instructions rely on, by its path, and say when to read it. An AI that is not told a file exists will not ask for it.

## Publishing

1. If the person's message gives a skill ID, the skill exists: do not create another. If it is still called "Untitled Skill", ask what to call it before you publish; the name comes from SKILL.md.
2. With no ID, agree one with the person, and the folder Slice OS should file it under (slice_skill_create lists them), and call slice_skill_create.
3. Publish with slice_skill_publish, as a preview ("preview": true) while the person is still deciding. Tell them to open the skill's page, read it, and choose Make it live when it is right.
4. A publish builds on what is there. Send only the files you add or change, and name the ones to remove in "remove". Every other file is carried over, pictures included.
5. Pictures and documents come from the person. If you can run commands, ask for slice_skill_upload and send them from the terminal. If you cannot, ask the person to add them on the skill's page, with Add files, and tell them which group each belongs in.
6. The person can change a text file by hand on the skill's page. If a publish is refused because of that, call slice_skill_read to read what they changed, keep it, and publish again with "replaces".

## What only the person can do

You cannot share a skill, make it Public, add it to anyone's AI, take it offline or delete it. Those are done by a person on the skill's page:

- **Share**: its owners add people by name, as viewers, editors or owners.
- **Public**: every member can open it, after a Slice admin's one-time OK.
- **Add to your AI**: each person chooses this for themselves before their AI can read the skill. Its owners and editors need not.

When you are done, tell the person where the skill's page is and that people they share it with must choose Add to your AI before their own AI can use it.
`;

const STARTER: { path: string; text: string }[] = [
  {
    path: "SKILL.md",
    text: `---
name: Clear status update
description: Write a short weekly status update a client can act on.
---

# How to write the update

1. Ask what changed this week, what is blocked, and what the client must decide.
2. Lead with the one thing the client most needs to know.
3. Keep it under 150 words. Use the checklist in references/checklist.md before you finish.
4. If you are unsure how it should read, see examples/before-and-after.md.

Never include anything the person has not told you. Ask instead of guessing.
`,
  },
  {
    path: "references/checklist.md",
    text: `# Checklist

- The first sentence says what the client needs to know or do.
- Every date is a date, not "soon".
- Each open item has a name beside it.
- Nothing is repeated from last week unless it changed.
`,
  },
  {
    path: "examples/before-and-after.md",
    text: `# Before and after

**Before:** "Work is progressing well and we are making good headway on several fronts."

**After:** "The survey closed Friday with 212 answers, enough to report on. We need your choice between the two report layouts by Wednesday to stay on schedule."

The second says what happened, in numbers, and what is needed, by when.
`,
  },
];

/** The guide and the starter skill. */
export function skillGuide(): { guide: string; starter: { path: string; text: string }[] } {
  return { guide: GUIDE, starter: STARTER };
}
