"use client";
// The second part of the Build with AI page (docs/member-apps.md): how an app gets built once a
// person's AI is connected. Making one starts at the launcher's plus button; the message for an
// AI is given there, for that app, and nowhere else. Left out while member apps are switched off,
// which the membership view says.
import { useEffect, useState } from "react";
import { loadView } from "../membership/membership-client";

export function MakeAnAppCard({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <section className="account-card connection-part" aria-labelledby="make-an-app">
      <h2 id="make-an-app">2. Build with your AI</h2>
      <ol className="connection-steps">
        <li>
          <p>
            Press the plus button on <a href="/">the Slice OS home page</a>. It makes an empty app
            and shows a message for your AI.
          </p>
        </li>
        <li>
          <p>Paste that message into your AI and answer its questions.</p>
        </li>
        <li>
          <p>
            The app appears in Slice OS as your AI builds it. It is private to you until you share
            it.
          </p>
        </li>
      </ol>
      <p className="field-note">
        An app is checked by nobody but you before the people you share it with can use it. Showing
        it to every member needs a Slice admin&apos;s OK.
      </p>
    </section>
  );
}

/** Shows this part unless the membership view says member apps are switched off. */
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
  return <MakeAnAppCard show={!off} />;
}
