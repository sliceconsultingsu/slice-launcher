"use client";
// The side bar's links to Organization and Platform. Each is drawn only for someone who is shown
// something on that page (src/membership/places.ts), so they appear once the person's
// permissions are known, and not at all for someone signed out.
import type { ReactNode } from "react";
import { useMe } from "./me";
import { AREAS, placesFor, type Area } from "./places";

type Place = Exclude<Area, "account">;

export function PlaceLinksView({
  places,
  here,
  icons,
  label,
}: {
  places: readonly Place[];
  /** The page being shown, so its link is marked as the current one. */
  here: string;
  icons: Record<Place, ReactNode>;
  /** A heading over the links, on the page that groups its side bar under headings. */
  label?: string;
}) {
  if (places.length === 0) return null;
  return (
    <div className="site-nav-group">
      {label && <p className="site-nav-label">{label}</p>}
      {places.map((place) => (
        <a
          key={place}
          className="site-nav-link"
          href={AREAS[place].href}
          aria-current={here === place ? "page" : undefined}
        >
          {icons[place]}
          {AREAS[place].title}
        </a>
      ))}
    </div>
  );
}

export function PlaceLinks(props: {
  here: string;
  icons: Record<Place, ReactNode>;
  label?: string;
}) {
  const me = useMe();
  return <PlaceLinksView places={me ? placesFor(me.permissions) : []} {...props} />;
}
