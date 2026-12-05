"use client";
// The second and third parts of the Build with AI page (docs/member-apps.md, docs/skills.md): how
// an app or a skill gets built once a person's AI is connected, and how to use a skill someone
// else wrote. Making one starts at the launcher's plus button; the message for an AI is given
// there, for that one thing, and nowhere else. Left out while member apps are switched off, which
// the membership view says.
import { useEffect, useState } from "react";
import { loadView } from "../membership/membership-client";

/** The guide to making an app, for a person and for their AI. */
export const MAKING_AN_APP_URL =
  "https://github.com/sliceconsultingsu/slice-launcher/blob/main/docs/building-an-app.md";

export function MakeAnAppCard({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <section className="account-card connection-part" aria-labelledby="make-an-app">
      <h2 id="make-an-app">2. Build with your AI</h2>
      <ol className="connection-steps">
        <li>
          <p>
            Press the plus button on <a href="/">the Slice OS home page</a> and choose{" "}
            <strong>New app</strong> or <strong>New skill</strong>. It makes an empty one and shows
            a message for your AI.
          </p>
        </li>
        <li>
          <p>Paste that message into your AI and answer its questions.</p>
        </li>
        <li>
          <p>
            What your AI builds appears in Slice OS as it goes. It is private to you until you share
            it.
          </p>
        </li>
      </ol>
      <p className="field-note">
        An app is checked by nobody but you before the people you share it with can use it. Showing
        it to every member needs a Slice admin&apos;s OK.
      </p>
      <p className="field-note">
        <a href={MAKING_AN_APP_URL} target="_blank" rel="noopener noreferrer">
          Making an app<span className="sr-only"> (opens in a new tab)</span>
        </a>{" "}
        is the full guide: what an app can and cannot do, and each step.
      </p>
    </section>
  );
}

/**
 * The third part (docs/skills.md): using a skill someone else wrote. A skill is instructions and
 * material for an AI, and reaches a person's AI only once that person adds it.
 */
export function UseASkillCard({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <section className="account-card connection-part" aria-labelledby="use-a-skill">
      <h2 id="use-a-skill">3. Use a skill</h2>
      <p>
        A skill is instructions and material a member wrote for an AI, such as how to build a deck
        the way Slice does. Your AI does the work wherever you are working.
      </p>
      <ol className="connection-steps">
        <li>
          <p>
            Open the skill from <a href="/">the Slice OS home page</a>, where each tab lists its
            skills under <strong>Skills</strong>, and read what it holds.
          </p>
        </li>
        <li>
          <p>
            Choose <strong>Add to your AI</strong>. Your AI cannot read a skill until you do.
          </p>
        </li>
        <li>
          <p>
            Ask your AI for the work and name the skill. The skill&apos;s <strong>Details</strong>{" "}
            has a message to copy.
          </p>
        </li>
      </ol>
      <p className="field-note">
        A skill is written by a member and checked by nobody at Slice. Add the ones whose author you
        trust, and remove one at any time from its page.
      </p>
    </section>
  );
}
/** Shows these parts unless the membership view says member apps are switched off. */
export function MakeAnApp() {
  const [off, setOff] = useState(false);
  useEffect(() => {
    let active = true;
    loadView()
      .then((view) => {
        if (active) setOff("appHost" in view && view.appHost === null);
      })
      .catch(() => {
        // Signed out, or the view could not be loaded: the steps stay, and lead to sign-in.
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <>
      <MakeAnAppCard show={!off} />
      <UseASkillCard show={!off} />
    </>
  );
}
