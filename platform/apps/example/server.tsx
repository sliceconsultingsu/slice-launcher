// The example app: the smallest built-in app there can be. It exists so that Slice OS's own
// checks have a built-in app to open, share and call. It keeps nothing and shows invented rows.
import type { AppModule } from "../../src/platform/contracts";

/** Invented rows, so the checks have something to read. */
const RECORDS = [
  { id: "example-1", name: "First example" },
  { id: "example-2", name: "Second example" },
];

export default {
  Page({ context }) {
    context.requirePermission("records.read");
    return (
      <section>
        <h1>Example app</h1>
        <p>Welcome, {context.member.name || "Slice member"}.</p>
        <p>This app is here for Slice OS&apos;s own checks. It keeps nothing.</p>
      </section>
    );
  },
  api({ context, path, method }) {
    context.requirePermission("records.read");
    if (path.length !== 1 || path[0] !== "records")
      return Response.json({ error: "Operation not found." }, { status: 404 });
    if (method !== "GET" && method !== "HEAD")
      return Response.json(
        { error: "This example is read-only. No records were changed." },
        { status: 405, headers: { Allow: "GET, HEAD" } },
      );
    return Response.json({ records: RECORDS });
  },
} satisfies AppModule;
