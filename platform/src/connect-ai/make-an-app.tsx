"use client";
// The "Make an app" card on the Connect your AI page (docs/member-apps.md): where making an app
// starts, which is the launcher's plus button. The message for an AI is given there, for that
// app, and nowhere else. Shown only while member apps are switched on, which the membership view
// says.
import { useEffect, useState } from "react";
import { loadView } from "../membership/membership-client";

export function MakeAnAppCard({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <section className="connection-boundary" aria-labelledby="make-an-app">
      <h2 id="make-an-app">Make an app</h2>
      <p>
        Once your AI is connected, it can build a small app for you and publish it here. Press the
        plus button on <a href="/">the Slice OS home page</a>: it makes an empty app and shows the
        message to give your AI. The app appears there as your AI builds it, and is private to you
        until you share it.
      </p>
      <p className="field-note">
        An app is checked by nobody but you before the people you share it with can use it. Showing
        it to every member needs a Slice admin&apos;s OK.
      </p>
    </section>
  );
}

/** Shows the card to a signed-in member while member apps are on. */
export function MakeAnApp() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let active = true;
    loadView()
      .then((view) => {
        if (active) setShow("appHost" in view && view.appHost !== null);
      })
      .catch(() => {
        // Signed out, or the view could not be loaded: the card simply stays hidden.
      });
    return () => {
      active = false;
    };
  }, []);
  // The card appears after the page has loaded, so a link to it (the launcher's "Make an app")
  // would otherwise leave the person at the top of the page.
  useEffect(() => {
    if (show && window.location.hash === "#make-an-app")
      document.getElementById("make-an-app")?.scrollIntoView();
  }, [show]);
  return <MakeAnAppCard show={show} />;
}
