"use client";
// The pop-up that lists a new client project for a semester. It only collects the client's name;
// the page sends the change and the server decides whether it is allowed.
import { AppDialog } from "../lib/app-dialog";

export function AddProjectDialog({
  semester,
  offered,
  onAdd,
  onClose,
}: {
  semester: string;
  /** Clients of earlier projects that have none this semester, offered by name. */
  offered: readonly string[];
  onAdd: (client: string) => void;
  onClose: () => void;
}) {
  return (
    <AppDialog title="Add a client project" onClose={onClose}>
      <form
        // The browser closes the pop-up when this is sent, and hands focus back to what opened it.
        method="dialog"
        className="form-stack place-form"
        onSubmit={(event) => {
          const client = String(new FormData(event.currentTarget).get("client") ?? "").trim();
          if (!client) {
            event.preventDefault();
            return;
          }
          onAdd(client);
        }}
      >
        <label>
          Client
          <input name="client" required maxLength={80} list="roster-clients" autoFocus />
        </label>
        <datalist id="roster-clients">
          {offered.map((client) => (
            <option key={client} value={client} />
          ))}
        </datalist>
        <p className="field-note">
          A project is one client&apos;s work for {semester}. Put its manager and consultants on it
          once it is listed. The same client next semester is a new project, so this semester&apos;s
          team stays on record.
        </p>
        <button className="primary-button" type="submit">
          Add project
        </button>
      </form>
    </AppDialog>
  );
}
