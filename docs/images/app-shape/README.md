# The app shape, in pictures

Captured by `pnpm test:e2e` (`platform/tests/e2e/app-shape.spec.ts`) on December 7, 2026. The app is the shape's starter, built by Slice OS from source; the person and the addresses are made up.

- [The first screen, desktop](starter-home-desktop.png): `screens/home.tsx` at the app's own address, in the frame Slice OS draws: the app's name, its two sections, and the links to its page on Slice OS.
- [The second screen, phone](starter-about-mobile.png): `screens/about.tsx`, at its own address, `/about`, with the sections along the bottom.
- [Under Slice OS's bar](starter-under-slice-os.png): the same app in a frame, as it is shown on Slice OS. The page around it is a stand-in for Slice OS's view of an app; the frame draws the sections and nothing else.
- [A profile read from Slice OS, desktop](profile-desktop.png): the kit's `Profile` part on a screen added for the test, drawing a made-up person as Slice OS answers `/__slice/people/<member ID>`.
- [The same, phone](profile-mobile.png).
- [A list kept on Slice OS, desktop](list-desktop.png): the starter that saves data. Two made-up people each added an entry; the one looking is offered **Not done** and **Remove** on their own entry and nothing on the other, as the app's `server.ts` says.
- [The same, phone](list-mobile.png).

To retake them, run `pnpm test:e2e` and copy the files named `app-shape-*.png` from `platform/test-results/`.

See [the app shape](../../member-apps.md#the-app-shape).
