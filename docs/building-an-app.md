# Making an app

**A new app on Slice is a member app.** You make it with your own AI, it gets its own address under `sliceos.app`, and it never enters this repository. The maintainer decided this on November 24, 2026. Before then, every app was a folder in this repository, added by pull request.

**Not everything worth sharing is an app.** If what you want is for an AI to do a kind of work well, such as building a deck the way Slice does, make a [skill](skills.md): instructions and material an AI reads, made the same way, from the same plus button.

This page says which kind of app to make and where the work happens. [Member apps](member-apps.md) describes how they work and what keeps them safe.

## The two kinds

|                      | Member app                                                                        | Built-in app                                                               |
| -------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Use it for           | Every new app                                                                     | Only an app the maintainer has agreed must be built in                     |
| Who makes it         | Any active member, with their AI                                                  | A contributor to this repository                                           |
| Where its files live | With the person who made it. Slice OS keeps every published version               | `platform/apps/<id>/` in this repository                                   |
| How it goes live     | The AI publishes it through Slice OS's tools. It is live at once                  | A pull request, the maintainer's review and a release of all of Slice OS   |
| Who can open it      | Its maker, until they share it. Its owners can show it to every member themselves | Slice admins, until its owners open it to people                           |
| Address              | `https://<id>.sliceos.app`                                                        | `https://sliceos.app/apps/<id>`                                            |
| What it can reach    | Only itself: its own files, and its own database once server code is switched on  | Slice OS's own runtime and database, which is why every change is reviewed |

## Make a member app

1. **Connect your AI to Slice.** Choose the AI button at the foot of Slice OS's side bar (it says **Connect your AI** until one is connected) and paste the page's one-line message into your AI, or follow [Connect your AI](connect-your-ai.md) yourself.
2. **Press the plus button** beside the search box in Slice OS. It makes an empty app called "Untitled Project 1" and opens it: an empty grid with a one-line message for your AI on it. There is no form to fill in. The app's address is made up for you and says nothing about the app; it never changes.
3. **Hand the message to your AI.** Copy it into Claude or ChatGPT. Your AI reads the builder's guide (`slice_app_guide`), asks what you need and what to call the app, and publishes a preview that only you can see (`slice_app_publish`).
4. **Try it and make it live.** The app appears in place of the grid within a few seconds, under the name you agreed. Ask your AI for changes, and choose **Make it live** in the bar above the app when it is right.
5. **Change small things yourself.** **Code**, at the top right, opens the app's code in a panel beside it. Change a word, a color or a number, choose **Save as preview**, and look at the result next to it. Your AI is told when you have changed something by hand, and builds on your version.
6. **Share it** with **Share** in the same bar, or **Settings** behind the three dots on its tile in Slice OS.

Every app has the same format. Your AI lists the app's sections and Slice OS draws its bar, in Slice OS's own look; sharing and settings are Slice OS's, never a screen the app builds ([the app shape](member-apps.md#the-app-shape)).

Every app opens like this when someone chooses it in Slice OS: the app, under one slim bar. The people you share an app with get the same bar, without the buttons that run the app.

No Git, pull request, build tool or Cloudflare account is involved, and you do not need a copy of this repository. Keep the app's files in a folder of your own.

## What a member app cannot do yet

Member apps were switched on for apps made of screens on November 24, 2026. A member app today cannot:

- **Call an outside service or load anything from another site.** It holds no secrets, so it cannot call an AI model.
- **Read Slice's own data,** beyond two things a page can ask for by name only: who holds which position and team now, and [Slice's history](history.md). No contact details, unless a Slice admin has chosen the app to be told them.
- **Send email or run on a schedule.**
- **Open a file a member keeps in [Files](files.md).** That is built and switched off ([Open with](files.md#opening-a-file-with-an-app)). Once it is on, an app says which kinds of file it opens, a member chooses the app from a file's menu in Files, and the app is given that one file. An app will never be able to list or search a member's files, and a Slice admin decides which apps members other than its owners and editors are offered.
- **Be opened by someone who is not a member.** [Pages open to people outside Slice](member-apps.md#pages-open-to-people-outside-slice), such as a sign-up form behind a QR code, are built and switched off. Once they are on, a Slice admin opens an app to outsiders, one app at a time; an app's owner cannot. An app has them as screens of their own, in a folder named `open/`, which your AI knows how to build once they are on.

Saving something between visits, sharing data between the people using an app, and offering tools to a member's AI all need [server code and a database](member-apps.md#server-code-and-a-database) for the app. That has been switched on since December 1, 2026, and one app uses it so far, so expect rough edges. An app's [tools](member-apps.md#tools-for-a-members-ai) reach other people's AI only after a Slice admin approves them. The size limits, and what has not yet been checked in production, are in [member apps](member-apps.md#what-an-app-can-be).

If your app needs one of these, do not build it in this repository as a way round the limit.

- **Make the part that fits now.** A reference page, a calculator, a checklist, or a template with a prompt to copy all work as screens.
- **Ask the maintainer.** They decide whether the app waits for the missing part or becomes a built-in app.

## Built-in apps

An app is built into Slice OS only when the maintainer has agreed to it before the work starts. The pull request says what the app needs that a member app cannot do, and links to that agreement. Then follow [adding a built-in app](adding-an-app.md).

No app is built in today. The Alumni directory was the only one. It became the member app `alumni-directory` on December 1, 2026, with its records and its AI tools, and its code left this repository: see [a built-in app that has moved](member-apps.md#a-built-in-app-that-has-moved).

## If you are an AI agent

When the person you are working with asks for a new app, tool, tracker, calculator or page for Slice:

1. **Do not create it in this repository.** Do not run `pnpm app:create`, add a folder under `platform/apps/` or open a pull request here for it.
2. **Tell them it will be a member app,** and what that means for them: its own address, live as soon as it is published, and private until they share it.
3. **Check that you are connected to Slice.** You should have tools named `slice_app_*`. If you do not, follow [Connect your AI](connect-your-ai.md). If your AI app cannot make the connection, say so and stop. Do not fall back to a built-in app.
4. **Call `slice_app_guide` and follow it.** It carries the current limits, taken from Slice OS's code. Where it differs from this page, the guide is right. If the person's message gives the ID of an app they started with Slice OS's plus button, publish to that app, under the name you agree with them; do not create another.
5. **Say what the app will not be able to do** before you build, using the list above. If the request depends on something in that list, stop and have the person ask the maintainer.
6. **Work in a folder outside this repository.** This repository is public. A member app's files, and any real data, do not belong in it.

You do not need a checkout of this repository to make a member app.
