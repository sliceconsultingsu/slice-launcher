"use client";
// The pop-up that puts one person on a position or a client's team without dragging. It is what a
// keyboard and a phone use, and it is also what asks for the office when someone is dropped on the
// board or the council. It only collects the choice; the board works out the change
// (src/membership/board.ts) and the server decides whether it is allowed.
import { useState } from "react";
import { AppDialog } from "../lib/app-dialog";
import { needsOffice, placeForKey, placeKey, placeName, roleOffered, samePlace } from "./board";
import type { Place, Placement } from "./board";
import { POSITIONS, PROJECT_ROLES } from "./contracts";
import type { ProjectRole, View } from "./contracts";
import { nextSemester } from "./semester";

export function PlaceDialog({
  firm,
  semester,
  person,
  from,
  to,
  onPlace,
  onClose,
}: {
  firm: View["firm"];
  semester: string;
  person: { id: string; name: string };
  /** Where the person was picked up from; null from the list of people. */
  from: Place | null;
  /** Where they were dropped, when the pop-up only has to ask for the rest. */
  to: Place | null;
  onPlace: (placement: Placement) => void;
  onClose: () => void;
}) {
  const [where, setWhere] = useState(to ? placeKey(to) : "");
  const target = placeForKey(firm, semester, where);
  const projects = firm.projects.filter((project) => project.semester === semester);
  const team = target?.kind === "project" ? projects.find((item) => item.id === target.id) : null;
  const cameFrom =
    from?.kind === "project"
      ? firm.projects
          .find((item) => item.id === from.id)
          ?.team.find((member) => member.memberId === person.id)
      : undefined;
  const moves = !!from && !!target && from.kind === target.kind && !samePlace(from, target);
  const following = nextSemester(semester);
  return (
    <AppDialog title={`Place ${person.name}`} onClose={onClose}>
      <form
        // The browser closes the pop-up when this is sent, and hands focus back to what opened it.
        method="dialog"
        className="form-stack place-form"
        onSubmit={(event) => {
          const form = new FormData(event.currentTarget);
          if (!target) {
            event.preventDefault();
            return;
          }
          onPlace({
            memberId: person.id,
            name: person.name,
            from,
            to: target,
            office: String(form.get("office") ?? ""),
            role: (form.get("role") as ProjectRole | null) ?? undefined,
            alsoNext: form.has("following"),
            keep: form.has("keep"),
          });
        }}
      >
        <label>
          Where
          <select
            name="where"
            required
            value={where}
            onChange={(event) => setWhere(event.target.value)}
          >
            <option value="">Select a position or a team</option>
            <optgroup label="Positions">
              {POSITIONS.map((item) => (
                <option key={item.id} value={placeKey({ kind: "position", id: item.id })}>
                  {item.name}
                </option>
              ))}
            </optgroup>
            {projects.length > 0 && (
              <optgroup label="Client teams">
                {projects.map((item) => (
                  <option key={item.id} value={placeKey({ kind: "project", id: item.id })}>
                    {item.client}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        {target && needsOffice(target) && (
          <label>
            Office
            {/* Focus goes straight to the office only after a drop, when it is all that is left to
                say. Someone choosing where with the keyboard is left in the list they are in. */}
            <input
              name="office"
              maxLength={80}
              placeholder="Such as VP of Finance"
              autoFocus={!!to}
            />
          </label>
        )}
        {team && (
          <label>
            On the team as
            <select name="role" key={where} defaultValue={cameFrom?.role ?? roleOffered(team)}>
              {PROJECT_ROLES.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {target?.kind === "position" && (
          <label className="check-label">
            <input type="checkbox" name="following" />
            <span>Also for {following}</span>
          </label>
        )}
        {from && moves && (
          <label className="check-label">
            <input type="checkbox" name="keep" />
            <span>
              {from.kind === "position"
                ? `Keep them under ${placeName(firm, from)} too`
                : `Keep them on the ${placeName(firm, from)} team too`}
            </span>
          </label>
        )}
        <p className="field-note">
          For {semester}.
          {from && moves
            ? ` Unless you keep it, this moves them from ${placeName(firm, from)}.`
            : " They keep anything else they hold."}{" "}
          A position gives no access; access comes from the person&apos;s level and each app&apos;s
          settings.
        </p>
        <button className="primary-button" type="submit">
          Place
        </button>
      </form>
    </AppDialog>
  );
}
