// How many files each person owns and how much room they take (docs/files.md), for a Slice
// admin. It names nothing about what any file is; the server refuses everyone else.
import { showBytes } from "./rules";

export type Stored = {
  person: { id: string; name: string; active: boolean };
  files: number;
  bytes: number;
};

export function StorageView({ people }: { people: Stored[] }) {
  return (
    <section className="files-storage" aria-labelledby="files-storage-title">
      <h2 id="files-storage-title">Storage by person</h2>
      {people.length === 0 ? (
        <p className="field-note">Nobody stores any files yet.</p>
      ) : (
        <div className="files-table">
          <table>
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Files</th>
                <th scope="col">Size</th>
              </tr>
            </thead>
            <tbody>
              {people.map((row) => (
                <tr key={row.person.id}>
                  <th scope="row">
                    {row.person.name}
                    {row.person.active ? "" : " (left Slice)"}
                  </th>
                  <td data-label="Files">{row.files}</td>
                  <td data-label="Size">{showBytes(row.bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
