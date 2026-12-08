# Skills: screenshots

Taken by `platform/tests/e2e/skills.spec.ts` on November 30, 2026 and, for the three that show a skill's owner, December 5, 2026, with invented people and a made-up skill. See [skills](../../skills.md).

| File                           | What it shows                                                                                                              |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `skill-page-desktop.png`       | A skill as someone it is shared with sees it: instructions, groups and pictures, with its owner's picture beside its name. |
| `skill-page-mobile.png`        | The same page at 390px, after the skill was added to the person's AI.                                                      |
| `skill-page-owner-desktop.png` | The page for the skill's owner, with **History**, **Share** and **Edit**.                                                  |
| `skill-blank-desktop.png`      | A skill nobody has built yet: the one line for its maker's AI.                                                             |
| `skills-section-desktop.png`   | The **Skills** section inside a tab in Slice OS, each card with its owner's picture.                                       |
| `profile-skills-desktop.png`   | A person's profile listing the skills they own that the viewer can open.                                                   |
| `new-menu-desktop.png`         | The plus button's list: **New app** or **New skill**.                                                                      |

`add-files-desktop.png` shows **Add files**: where each chosen file would go, and one left out with the reason (written by the test as `skill-add-files-desktop.png`).

`skill-writing-desktop.png` shows **Write the instructions** on an empty skill: a `SKILL.md` being written by hand, before the skill has any version. `skill-blank-desktop.png` now shows both ways to start an empty skill: the message for an AI, and building it by hand.

To retake them, run `pnpm test:e2e` and copy the files of the same names from `platform/test-results/skills-*/` (the last two are written there as `launcher-skills-section-desktop.png` and `launcher-new-menu-desktop.png`).

The four `folder*` pictures show [folders](../../skills.md#folders), taken on December 8, 2026 with made-up skills: `folders-desktop.png` and `folders-mobile.png` are the **Skills** section as one tile per folder, and `folder-open-desktop.png` and `folder-open-mobile.png` are one folder opened, with **All folders** to go back. The test writes them as `skill-folders-*.png` and `skill-folder-open-*.png`. `folders-mockup.png` is the drawing the design was agreed from.
