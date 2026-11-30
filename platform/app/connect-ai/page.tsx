import { SetupNotice } from "../../src/ai-connections/setup-notice";
import { CopyField } from "../../src/connect-ai/copy-field";
import { MakeAnApp } from "../../src/connect-ai/make-an-app";
import { ConnectionStatus } from "../../src/ai-connections/connection-status";
import {
  agentGuideUrl,
  agentInstructions,
  agentMessage,
  connectionAddress,
} from "../../src/connect-ai/instructions";

export default function ConnectAiPage() {
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <a className="brand" href="/" aria-label="Slice Consulting home">
          <img
            src="/brand/slice-logo.png"
            alt="Slice Consulting — Syracuse University"
            width="180"
            height="100"
          />
        </a>
        <div className="header-divider" aria-hidden="true" />
        <span className="workspace-label">App Launcher</span>
        <ConnectionStatus />
        <a className="account-link" href="/">
          Applications
        </a>
      </header>
      <main id="main" className="workspace-main connection-guide">
        <p className="eyebrow">Your account. Your permissions.</p>
        <h1>Build with AI</h1>
        <p className="connection-intro">
          Your own AI can build apps on Slice and use Slice tools, with the access you already have.
          Connect it once, then build.
        </p>
        <SetupNotice />
        <section className="account-card connection-part" aria-labelledby="connect">
          <h2 id="connect">1. Connect your AI</h2>
          <p>
            Paste this into your AI and it walks you through connecting. You do the sign-in
            yourself. When it has worked, the top bar here shows <strong>AI connected</strong>.
          </p>
          <CopyField
            id="agent-message"
            label="Message for your AI"
            value={agentMessage}
            buttonLabel="Copy the message"
            multiline
            rows={3}
          />
          <details className="connection-details">
            <summary>Set it up yourself</summary>
            <ol className="connection-steps">
              <li>
                <h3>Check your Slice account</h3>
                <p>
                  <a href="/account">Open your account</a>, complete your profile if asked, and
                  check that your membership is active. If approval is pending, contact the Slice
                  maintainer.
                </p>
              </li>
              <li>
                <h3>Add Slice to your AI app</h3>
                <p>
                  In your AI app, add a custom connector (also called an MCP server) named Slice,
                  with this address.
                </p>
                <CopyField
                  id="connection-address"
                  label="Slice MCP server address"
                  value={connectionAddress}
                  buttonLabel="Copy server address"
                />
                <ul className="connection-clients">
                  <li>
                    <strong>Claude</strong> (web and desktop): Customize → Connectors → Add → Add
                    custom connector. Free plans allow one custom connector. On Team and Enterprise
                    plans, an owner adds it for the organization first.
                  </li>
                  <li>
                    <strong>ChatGPT</strong>: Plugins → + → Add custom MCP server, with OAuth
                    sign-in. Full support is on Business, Enterprise and Edu plans; other plans may
                    be limited to reading.
                  </li>
                  <li>
                    <strong>Claude Code</strong>: run{" "}
                    <code>claude mcp add --transport http slice</code> followed by the address, then
                    sign in when asked.
                  </li>
                </ul>
                <p className="field-note">
                  Menu names checked against Anthropic and OpenAI help pages on November 5, 2026.
                  Apps change; if a menu differs, ask your AI to check its current instructions.
                </p>
              </li>
              <li>
                <h3>Sign in and choose Allow</h3>
                <p>
                  Your AI app opens a browser. Sign in with your Slice account if asked. Slice shows
                  an approval page naming the app and where it returns to. Check both, then choose
                  Allow.
                </p>
              </li>
              <li>
                <h3>Check it worked</h3>
                <p>
                  Ask your AI to list your Slice apps. You can see and disconnect connected apps
                  from <a href="/account#connected-apps">your account</a>.
                </p>
              </li>
            </ol>
            <p className="field-note">
              MCP is the connection that lets an AI use tools provided by an app. Adding this
              address does not give the AI extra permissions.
            </p>
          </details>
          <details className="connection-details">
            <summary>If your AI cannot open links</summary>
            <p>
              Paste this longer message instead. It holds the same steps as{" "}
              <a href={agentGuideUrl} target="_blank" rel="noopener noreferrer">
                the setup guide<span className="sr-only"> (opens in a new tab)</span>
              </a>
              , which anyone can read before signing in.
            </p>
            <CopyField
              id="agent-instructions"
              label="The same steps, written out"
              value={agentInstructions}
              buttonLabel="Copy the whole message"
              multiline
            />
          </details>
        </section>
        <MakeAnApp />
        <section className="connection-boundary" aria-labelledby="connection-access">
          <h2 id="connection-access">You stay in control</h2>
          <p>
            Any AI app that supports MCP sign-in can connect, so choose one you trust with Slice
            information: what Slice tools return goes to that app and its AI provider. Enter
            passwords and verification codes only in the sign-in window, never in the AI chat.
          </p>
          <p>
            Your AI only receives tools allowed for your account. Today that can include the tools
            for making your own apps, and the tools of any app you can open that offers some, such
            as the Alumni directory. If you cannot open an app yet, the list of apps your AI sees
            may be empty. This does not enable member administration.
          </p>
        </section>
      </main>
    </div>
  );
}
