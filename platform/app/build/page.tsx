import { redirect } from "next/navigation";

// The Build page is gone: a new app starts from the plus button on the launcher, and each app is
// reached from its own tile. Old links keep working.
export default function BuildPage() {
  redirect("/");
}
