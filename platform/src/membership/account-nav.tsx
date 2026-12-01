"use client";
import { useEffect, useState } from "react";
import { Avatar } from "../people/avatar";
export function AccountNav() {
  const [name, setName] = useState("Account");
  const [photo, setPhoto] = useState<string>();
  useEffect(() => {
    let active = true;
    fetch("/api/membership", { cache: "no-store", redirect: "error" })
      .then(async (response) => {
        if (!response.ok) return;
        const data = (await response.json()) as { me?: { name?: string; photo?: string } };
        if (!active) return;
        if (data.me?.name) setName(data.me.name);
        if (typeof data.me?.photo === "string") setPhoto(data.me.photo);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return (
    <a className="account-nav" href="/account">
      <Avatar className="account-avatar" name={name} photo={photo} size={34} />
      <span>{name}</span>
    </a>
  );
}
