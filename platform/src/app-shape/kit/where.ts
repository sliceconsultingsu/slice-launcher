// Which of an app's two pages this is. The page a member is given starts with start(). The page
// under /open/, which is served to people outside Slice (docs/member-apps.md, "Pages open to
// people outside Slice"), starts with startOpen(), and from then on the kit asks Slice OS
// nothing. It goes by how the page was started and not by its address, because an app with no
// open screens may have a member screen named "open", at /open.
let open = false;

/** Says this page is the open one. startOpen() calls it, before anything is drawn. */
export const markOpen = () => {
  open = true;
};

/** True on the page served to people outside Slice, where nobody is identified. */
export const onOpenPage = () => open;

/** True for an address the open page holds: /open, and anything under /open/. */
export function underOpen(address: string): boolean {
  const path = address.split(/[?#]/)[0];
  return path === "/open" || path.startsWith("/open/");
}
