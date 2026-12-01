# Built-in apps

**Making a new app? It does not go here.** A new app on Slice is a member app, made with your own AI and published through Slice OS: start with [making an app](../../docs/building-an-app.md).

This folder holds the apps built into Slice OS, one folder each. None is built in today: the Alumni directory, the only one there has been, became a member app on December 1, 2026. What is here is [example](example/README.md), a small app with made-up records that Slice OS's own checks use and the live site does not serve. To start a built-in app, once the maintainer has agreed to it, run from the repository root:

```sh
pnpm app:create my-tool "My tool"
```

You will get:

```text
platform/apps/my-tool/
  README.md     What this app does, its access rules, icon credit and how to test it
  app.json      Public name, description, action permissions (withAccess marks ordinary use) and optional workInProgress
  icon.svg      Launcher icon (replace the grey starter; icon.png also works)
  guide.md      Consultant guide, shown from Details on the app's launcher card
  server.tsx    Starter screen; optional API and MCP tool handlers
```

Add app-specific UI, business logic and tests in this same folder. The platform discovers `app.json` files and generates its catalog, import registry, published icons and guides with `pnpm apps:sync`. Apps appear at `/apps/<id>` and inherit login, permissions, MCP and one deployment.

Follow [adding a built-in app](../../docs/adding-an-app.md), the [design profile](../../docs/design-profile.md) and [contributing](../../CONTRIBUTING.md). The singular [platform/app/](../app/) folder contains shared routing, not the place to start a business app. The shared platform implementation is in [platform/src/](../src/).
