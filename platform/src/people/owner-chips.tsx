// An app's owners where the app is shown: their icons on its card, and their names in a sentence.
// Each one is a link to that person's profile. What is shown is what the server told this viewer.
import { Fragment } from "react";
import type { AppOwner } from "../membership/contracts";
import { Avatar } from "./avatar";
import { inCardOrder, ownerLine, profileUrl } from "./owners";

/** How many owners a card shows as icons before it counts the rest. */
export const MOST_ICONS = 3;

/**
 * The owners of one app or skill as icons, for its card and for a skill's page. Hovering an icon or moving keyboard focus to it
 * shows who the person is and whether they started the app; the styles do that, and the page's
 * script puts the note away on Escape. The whole of it is one link to the person's profile, so a
 * tap goes straight there. Renders nothing for an app with no named owner.
 */
export function OwnerChips({
  owners,
  app,
  kind = "app",
}: {
  owners: readonly AppOwner[];
  /** The name of what they own, for the list's label. */
  app: string;
  /** Whether that is an app or a skill, for what each owner's note says. */
  kind?: "app" | "skill";
}) {
  if (owners.length === 0) return null;
  const ordered = inCardOrder(owners);
  const shown = ordered.slice(0, MOST_ICONS);
  const rest = ordered.slice(MOST_ICONS);
  return (
    <ul className="owner-chips" aria-label={`Owners of ${app}`}>
      {shown.map((owner) => (
        <li key={owner.id} className="owner-hint">
          <a className="owner-link" href={profileUrl(owner.id)}>
            <Avatar className="owner-avatar" name={owner.name} photo={owner.photo} size={32} />
            <span className="owner-note">
              <strong>{owner.name}</strong>
              <span className="sr-only">. </span>
              {owner.title && (
                <>
                  <span>{owner.title}</span>
                  <span className="sr-only">. </span>
                </>
              )}
              <span>{ownerLine(owner, kind)}</span>
              <span className="sr-only">. </span>
              <span className="owner-note-action">View profile</span>
            </span>
          </a>
        </li>
      ))}
      {rest.length > 0 && (
        <li className="owner-more">
          <span aria-hidden="true">+{rest.length}</span>
          <span className="sr-only">
            and {rest.length} more: {rest.map((owner) => owner.name).join(", ")}
          </span>
        </li>
      )}
    </ul>
  );
}

const sentence = new Intl.ListFormat("en", { style: "long", type: "conjunction" });

/** "Owned by Ana Example and Max Example", each name a link to that person's profile. */
export function OwnedBy({ owners }: { owners: readonly AppOwner[] }) {
  // The list is worded by the browser ("A, B and C"); each name in it is then made a link.
  let next = 0;
  const parts = sentence
    .formatToParts(owners.map((owner) => owner.name))
    .map((part) => ({ text: part.value, owner: part.type === "element" ? owners[next++] : null }));
  return (
    <>
      Owned by{" "}
      {parts.map((part, at) =>
        part.owner ? (
          <a key={part.owner.id} href={profileUrl(part.owner.id)}>
            {part.text}
          </a>
        ) : (
          <Fragment key={at}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}
