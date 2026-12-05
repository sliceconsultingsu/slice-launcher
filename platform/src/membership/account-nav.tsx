"use client";
import { Avatar } from "../people/avatar";
import { useMe } from "./me";
/** The person's own link at the foot of the side bar. `current` marks it on their account page. */
export function AccountNav({ current = false }: { current?: boolean }) {
  const me = useMe();
  const name = me?.name || "Account";
  return (
    <a className="account-nav" href="/account" aria-current={current ? "page" : undefined}>
      <Avatar className="account-avatar" name={name} photo={me?.photo} size={34} />
      <span>{name}</span>
    </a>
  );
}
