"use client";
// The guided walkthrough for connecting an AI: four steps, each with a drawing of what to click.
// It opens by itself once, on the home page, for a member with no AI connected, and it is always
// behind a button on the Build with AI page. What it says is in tour.ts.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { loadConnectionStatus } from "../ai-connections/connection-status";
import { CONNECTIONS_HREF, type StatusView } from "../ai-connections/status";
import { CopyField } from "./copy-field";
import { connectionAddress } from "./instructions";
import {
  TOUR_CLIENTS,
  TOUR_HASH,
  TOUR_STEPS,
  isConnected,
  markTourSeen,
  offerTour,
  tourClient,
  tourSeen,
  type TourClient,
} from "./tour";

/** How often the walkthrough asks whether the connection has been made, while it is open. */
const CHECK_EVERY_MS = 5_000;

const checkStatus = () =>
  loadConnectionStatus(
    (input, init) => fetch(input, init),
    () => new Date(),
  );

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** A numbered mark on a drawing, matching the numbered line under it. */
function Mark({ n }: { n: number }) {
  return <span className="tour-mark">{n}</span>;
}

/**
 * A drawing of where to click. It is a sketch of the kind of screen a person will see, not a copy
 * of any AI app's own screen, and it is hidden from screen readers: the numbered lines under it
 * say the same thing in words.
 */
function AddDrawing({ client }: { client: TourClient }) {
  if (client.drawing === "terminal")
    return (
      <div className="tour-draw tour-draw-terminal" aria-hidden="true">
        <span>$ claude mcp add --transport http slice {connectionAddress}</span>
        <Mark n={2} />
      </div>
    );
  return (
    <div className="tour-draw tour-draw-settings" aria-hidden="true">
      <div className="tour-draw-menu">
        <span>General</span>
        <span>Profile</span>
        <span className="tour-draw-hit">
          {client.menu}
          <Mark n={1} />
        </span>
        <span>Privacy</span>
      </div>
      <div className="tour-draw-form">
        <span className="tour-draw-label">Name</span>
        <span className="tour-draw-field">Slice</span>
        <span className="tour-draw-label">Address</span>
        <span className="tour-draw-field">
          {connectionAddress}
          <Mark n={2} />
        </span>
        <span className="tour-draw-button">
          Add
          <Mark n={3} />
        </span>
      </div>
    </div>
  );
}

function AllowDrawing({ client }: { client: TourClient }) {
  return (
    <div className="tour-draw tour-draw-allow" aria-hidden="true">
      <div className="tour-draw-form">
        <span className="tour-draw-label">Slice OS</span>
        <strong>
          {client.name} wants to use Slice as you
          <Mark n={1} />
        </strong>
        <span className="tour-draw-label">It returns to the address shown here</span>
        <span className="tour-draw-row">
          <span className="tour-draw-quiet">Deny</span>
          <span className="tour-draw-button">
            Allow
            <Mark n={2} />
          </span>
        </span>
      </div>
    </div>
  );
}

export function ConnectAiTour({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [at, setAt] = useState(0);
  const [clientId, setClientId] = useState<string>(TOUR_CLIENTS[0].id);
  const [status, setStatus] = useState<StatusView | null>(null);
  const client = tourClient(clientId);
  const step = TOUR_STEPS[at];
  const last = at === TOUR_STEPS.length - 1;
  const connected = isConnected(status);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  // The walkthrough notices the connection on its own, so the last step needs no button to check.
  useEffect(() => {
    let active = true;
    async function refresh() {
      const next = await checkStatus();
      if (active) setStatus(next);
    }
    void refresh();
    const timer = window.setInterval(refresh, CHECK_EVERY_MS);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  // The status in the bar is told as soon as the walkthrough sees a connection.
  useEffect(() => {
    if (connected) window.dispatchEvent(new Event("slice-connections-changed"));
  }, [connected]);
  const go = (next: number) => {
    setAt(next);
    // A screen reader is taken to the new step's title; a sighted person sees it change.
    window.requestAnimationFrame(() => heading.current?.focus());
  };

  // Drawn at the top of the document, not inside the page that opened it, so that page's own
  // rules for its text and lists do not reach in.
  return createPortal(
    <dialog ref={dialog} className="tour" aria-labelledby="tour-title" onClose={onClose}>
      <div className="tour-panel">
        <div className="tour-steps">
          <div>
            <h2 id="tour-title">Connect your AI</h2>
            <p>About three minutes. You do it once.</p>
          </div>
          <ol>
            {TOUR_STEPS.map((item, index) => {
              // A step is finished once a person has moved past it. The last one is finished
              // when they are on it and the connection is there, and not before: marked early,
              // it read as if it were the step being shown.
              const done = index < at || (connected && last && index === at);
              return (
                <li
                  key={item.id}
                  aria-current={index === at ? "step" : undefined}
                  data-done={done || undefined}
                >
                  <span aria-hidden="true">{done ? "✓" : index + 1}</span>
                  {item.name}
                  {done && <span className="sr-only"> (done)</span>}
                </li>
              );
            })}
          </ol>
          <p className="tour-later">
            You can leave now and come back: this walkthrough is always behind the AI button at the
            foot of the side bar.
          </p>
        </div>
        <div className="tour-body">
          <p className="tour-count">
            Step {at + 1} of {TOUR_STEPS.length}
          </p>
          <h3 ref={heading} tabIndex={-1}>
            {step.id === "add" ? `Add Slice to ${client.name}` : step.name}
          </h3>
          {step.id === "choose" && (
            <>
              <p className="tour-lead">
                Slice OS works with your own AI app. Pick the one you use. You can connect another
                one later.
              </p>
              <fieldset className="tour-choices">
                <legend className="sr-only">Your AI app</legend>
                {TOUR_CLIENTS.map((option) => (
                  <label key={option.id}>
                    <input
                      type="radio"
                      name="tour-client"
                      value={option.id}
                      checked={option.id === client.id}
                      onChange={() => setClientId(option.id)}
                    />
                    {option.name}
                  </label>
                ))}
              </fieldset>
              <p className="field-note">
                Choose one you trust with Slice information: what Slice tools return goes to that
                app and its provider. Connecting it gives it no more access than you have.
              </p>
            </>
          )}
          {step.id === "add" && (
            <>
              <p className="tour-lead">
                Add Slice to {client.name} with the address below. It is the only thing you paste.
              </p>
              <AddDrawing client={client} />
              <ol className="tour-todo">
                {client.todo.map((line, index) => (
                  <li key={line}>
                    <Mark n={index + 1} />
                    <span>{line}</span>
                  </li>
                ))}
              </ol>
              <CopyField
                id="tour-address"
                label="Slice address"
                value={connectionAddress}
                buttonLabel="Copy address"
              />
              {client.note && <p className="field-note">{client.note}</p>}
            </>
          )}
          {step.id === "allow" && (
            <>
              <p className="tour-lead">
                {client.name} opens a browser. Sign in with your Slice account if asked. Slice shows
                a page naming the app and where it returns to.
              </p>
              <AllowDrawing client={client} />
              <ol className="tour-todo">
                <li>
                  <Mark n={1} />
                  <span>Check the app&rsquo;s name and where it returns to.</span>
                </li>
                <li>
                  <Mark n={2} />
                  <span>Choose Allow.</span>
                </li>
              </ol>
              <p className="field-note">
                Enter passwords and verification codes only in the sign-in window, never in the AI
                chat.
              </p>
            </>
          )}
          {step.id === "check" &&
            (connected ? (
              <>
                <p className="tour-result" data-kind="done">
                  <span className="tour-dot" aria-hidden="true" />
                  Your AI is connected.
                </p>
                <p className="tour-lead">
                  Ask it to list your Slice apps to see it work. You can see and disconnect AI
                  connections at <a href={CONNECTIONS_HREF}>the top of this page</a>.
                </p>
              </>
            ) : (
              <>
                <p className="tour-lead">
                  In {client.name}, ask: <strong>list my Slice apps</strong>. If it answers, you are
                  connected.
                </p>
                <p className="tour-result" data-kind="waiting" role="status">
                  <span className="tour-dot" aria-hidden="true" />
                  {status
                    ? "Waiting for your AI to connect. This notices by itself when it does."
                    : "Slice OS cannot see connections from here right now."}
                </p>
              </>
            ))}
          <div className="tour-foot">
            {!last && (
              <button type="button" className="text-button" onClick={() => dialog.current?.close()}>
                Skip for now
              </button>
            )}
            <span className="tour-foot-end">
              {at > 0 && (
                <button type="button" className="secondary-button" onClick={() => go(at - 1)}>
                  Back
                </button>
              )}
              {last ? (
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => dialog.current?.close()}
                >
                  Done
                </button>
              ) : (
                <button type="button" className="primary-button" onClick={() => go(at + 1)}>
                  Next
                </button>
              )}
            </span>
          </div>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}

/**
 * Opens the walkthrough once, unasked, for a member on the home page who has no AI connected.
 * It is remembered in the browser as soon as it opens, so leaving it any way is leaving it for
 * good; after that it is opened from the Build with AI page.
 */
export function TourOnFirstVisit() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let active = true;
    if (tourSeen(browserStorage())) return;
    void checkStatus().then((status) => {
      if (!active || !offerTour(status, false)) return;
      markTourSeen(browserStorage());
      setOpen(true);
    });
    return () => {
      active = false;
    };
  }, []);
  return open ? <ConnectAiTour onClose={() => setOpen(false)} /> : null;
}

/**
 * The way back to the walkthrough at any time. An address ending in #walkthrough opens it at
 * once, whether the page was opened at that address or a link on it was followed.
 */
export function TourButton() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const openIfAsked = () => {
      if (window.location.hash === TOUR_HASH) setOpen(true);
    };
    const timer = window.setTimeout(openIfAsked, 0);
    window.addEventListener("hashchange", openIfAsked);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", openIfAsked);
    };
  }, []);
  return (
    <>
      <button type="button" className="secondary-button" onClick={() => setOpen(true)}>
        Open the walkthrough
      </button>
      {open && (
        <ConnectAiTour
          onClose={() => {
            markTourSeen(browserStorage());
            // Leaving it also takes its name off the address, so a reload does not reopen it.
            if (window.location.hash === TOUR_HASH)
              window.history.replaceState(null, "", window.location.pathname);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
