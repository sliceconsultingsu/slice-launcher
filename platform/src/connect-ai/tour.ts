// The guided walkthrough for connecting an AI: its steps, what each AI app needs a person to
// do, and when Slice OS offers it unasked. Pure, so it runs in the browser and in tests.
import type { StatusView } from "../ai-connections/status";
import { connectionAddress } from "./instructions";

export const TOUR_STEPS = [
  { id: "choose", name: "Choose your AI app" },
  { id: "add", name: "Add Slice to it" },
  { id: "allow", name: "Sign in and choose Allow" },
  { id: "check", name: "Check it worked" },
] as const;
export type TourStepId = (typeof TOUR_STEPS)[number]["id"];

export type TourClient = {
  id: "claude" | "chatgpt" | "claude-code";
  name: string;
  /** What the drawing shows: a settings page with a menu and a form, or a terminal. */
  drawing: "settings" | "terminal";
  /** The entry in the app's settings menu that the drawing marks. */
  menu: string;
  /** What to do, in order. Each is one sentence a person can follow without the others. */
  todo: readonly string[];
  /** What is true of this app's plans, or null. */
  note: string | null;
};

/**
 * The same menu names as the Build with AI page, which were checked against Anthropic and OpenAI
 * help pages on November 5, 2026. Change both together.
 */
export const TOUR_CLIENTS: readonly TourClient[] = [
  {
    id: "claude",
    name: "Claude",
    drawing: "settings",
    menu: "Connectors",
    todo: [
      "Open Customize, then Connectors.",
      "Choose Add, then Add custom connector. Name it Slice and paste the address.",
      "Choose Add. Claude opens a Slice sign-in page next.",
    ],
    note: "Free plans allow one custom connector. On Team and Enterprise plans, an owner adds it for the organization first.",
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    drawing: "settings",
    menu: "Plugins",
    todo: [
      "Open Plugins and choose the plus.",
      "Choose Add custom MCP server. Name it Slice and paste the address.",
      "Choose sign-in with OAuth and add it. ChatGPT opens a Slice sign-in page next.",
    ],
    note: "Full support is on Business, Enterprise and Edu plans; other plans may be limited to reading.",
  },
  {
    id: "claude-code",
    name: "Claude Code",
    drawing: "terminal",
    menu: "Terminal",
    todo: [
      "Open a terminal.",
      `Run: claude mcp add --transport http slice ${connectionAddress}`,
      "Sign in when Claude Code asks. It opens a Slice sign-in page next.",
    ],
    note: null,
  },
];

export const tourClient = (id: string): TourClient =>
  TOUR_CLIENTS.find((client) => client.id === id) ?? TOUR_CLIENTS[0];

/** The end of an address that opens the walkthrough on the Build with AI page. */
export const TOUR_HASH = "#walkthrough";
/** The address that opens the walkthrough from anywhere, such as a link inside an app. */
export const TOUR_ADDRESS = `/connect-ai${TOUR_HASH}`;

/** Where this browser remembers that the walkthrough was shown, so it is offered only once. */
export const TOUR_SEEN_KEY = "slice-os.connect-ai-tour";

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

/** Whether this browser has shown the walkthrough before. A browser that keeps nothing says yes. */
export function tourSeen(storage: Storage | null): boolean {
  try {
    return storage ? storage.getItem(TOUR_SEEN_KEY) !== null : true;
  } catch {
    return true;
  }
}

export function markTourSeen(storage: Storage | null): void {
  try {
    storage?.setItem(TOUR_SEEN_KEY, "seen");
  } catch {
    // A browser that refuses to keep it shows the walkthrough again next time; nothing breaks.
  }
}

/**
 * Whether to open the walkthrough unasked on the home page: only for someone who has no working
 * AI connection, in a browser that has not shown it, and only where connecting is switched on.
 * `status` is null when connecting is off or could not be checked, and then nothing opens.
 */
export function offerTour(status: StatusView | null, seen: boolean): boolean {
  return !seen && status?.kind === "connect";
}

/** Whether the status says an AI is connected, for the last step. */
export const isConnected = (status: StatusView | null): boolean =>
  status !== null && status.kind !== "connect";
