/** What the word Private leaves out. Slice's admins run every app, whoever it is shared with. */
export const PRIVATE_NOTE = "Slice admins can still see and open this app.";

export interface PrivateHintProps {
  /** How the word itself looks: a pill on a card, a status badge in a bar, or plain text. */
  className?: string;
}

/**
 * The word Private with a note saying who else can open the app. The note is always in the page
 * for a screen reader. Everyone else is shown it while the word is hovered, holds keyboard focus
 * or has been tapped; the platform's styles do that. The host page also puts the note away on
 * Escape and slides it sideways so it stays inside the window and, on a card, inside the card.
 */
export function PrivateHint({ className = "" }: PrivateHintProps) {
  return (
    <span className={`private-hint ${className}`.trim()} tabIndex={0}>
      Private
      <span className="private-hint-note">
        <span className="sr-only">. </span>
        {PRIVATE_NOTE}
      </span>
    </span>
  );
}
