<img src="platform/public/brand/slice-logo.png" alt="Slice Consulting — Syracuse University" width="320" />

# Slice OS

Slice OS is one home for Slice Consulting's internal tools. Consultants sign in once; each tool uses the same account, permissions and release process.

**Live app:** [sliceos.app](https://sliceos.app) — sign in with your approved Slice account.

**Making an app? Start with [making an app](docs/building-an-app.md).** A new app is a member app: you make it with your own AI, it gets its own address under `sliceos.app`, and it never enters this repository. The folder [platform/apps/](platform/apps/README.md) is for built-in apps the maintainer has agreed to. To teach an AI how to do a kind of work instead, make a [skill](docs/skills.md): it is made the same way and never enters this repository either.

## Start here

| I want to…                             | Go to…                                                                               |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| Use the platform                       | [Open Slice](https://sliceos.app) and sign in with your approved account             |
| Understand the folders                 | [Repository map](docs/repository-map.md)                                             |
| Make a new app                         | [Making an app](docs/building-an-app.md)                                             |
| Change the platform or a built-in app  | [Contributing](CONTRIBUTING.md), then [adding a built-in app](docs/adding-an-app.md) |
| Work with an AI coding agent           | Ask it to read [AGENTS.md](AGENTS.md) first                                          |
| Understand roles and access            | [Membership guide](docs/membership.md)                                               |
| Connect an approved AI client          | [Connect your AI](docs/connect-your-ai.md)                                           |
| Find technical or operational guidance | [Documentation index](docs/README.md)                                                |

## Recommended AI models

Use **Claude Opus 5.5** or **GPT-6 Astra**, with **High** reasoning for planning and **Medium** for implementation. Avoid weaker models for code changes to help reduce the risk of breaking existing features. Every change still needs tests and review. See [the shared model guidance](skills/models.md), including what to do if a model is unavailable.

## Skills for your AI agent

Your agent should explain work in clear business language and help you learn as you go. [AGENTS.md](AGENTS.md) sets that standard. The [skills section](skills/README.md) gives your agent reusable work guides, starting with **Superpowers** for planning, solving problems and checking results. Follow its setup guide; adding a link does not install skills in your tool.

## What is ready?

The home page of apps, member approval, access levels, per-app settings (each app Public or Private, with its own owners, editors and viewers), activity history, shared app routes, shared MCP adapter and CI/deployment pipeline are implemented. **No app is built in today.** The Alumni directory, the only one there has been, became a member app on December 1, 2026. [platform/apps/](platform/apps/README.md) holds one small example app with made-up records, which Slice OS's own checks use and the live site does not serve.

**Member apps are the main way to make an app on Slice.** Members making their own apps with their AI, each at its own address under `sliceos.app`, has been **switched on since November 24, 2026**, for apps made of screens: see [member apps](docs/member-apps.md) for what it covers, what is still off (server code and a database per app) and what has not been tried with a real member yet.

An ordinary Member can view the member directory by default. Admin permissions come from being a Slice admin or from explicitly assigned permissions. Slice admins have full access even if their **base access level** is called Member. The account screen distinguishes the effective organization role from that base level. See [how access works](docs/membership.md).

Remote MCP clients (AI apps) sign in through Slice's own OAuth and act with consultants' own identities and permissions. Members see connection status at the foot of the side bar, and that button leads to the page where they connect an AI and manage their AI connections. Live use requires the activation steps in [MCP](docs/mcp.md#activate-remote-sign-in) and a real sign-in check; a successful code deployment does not prove that setup is complete.

## Where things go

```text
platform/
  apps/             Built-in apps: one folder each, with app.json, server.tsx and README.md
  app/              Shared web routes; maintained by the platform team
  src/              Shared login, permissions, launcher and MCP code
  migrations/       Database changes reviewed by a maintainer
packages/
  ui/               Reusable visual components
  config/           Shared code-formatting and checking rules
skills/             Work guides for consultants’ AI agents; start with Superpowers
scripts/            Scaffolding, repository checks and release tooling
docs/               Current guides, plus clearly marked historical reports
.github/            Automated checks and deployment workflows
```

`platform/app/` (singular) is the framework's routing folder. **A built-in app belongs in `platform/apps/` (plural).** Its metadata and permissions live in its `app.json`; imports and the Slice OS catalog are generated for you. A member app has no folder here: its files stay with the person who made it.

## Run locally

Install Node.js **22.13+ within 22.x**, or **24.x**, and **pnpm 10.17.1**. From the repository folder:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the local address printed in the terminal. This starts Slice OS; local development does not bypass sign-in or give you production member data. Automated browser tests use disposable accounts. See [testing](docs/testing.md) and [membership configuration](docs/membership.md) when working on protected screens.

You do not need any of this to make a member app; see [making an app](docs/building-an-app.md). To create a built-in app, once the maintainer has agreed to one:

```sh
pnpm app:create my-tool "My tool"
```

This creates `platform/apps/my-tool/` and registers `/apps/my-tool`. It creates a starter, not a finished directory. Follow [the built-in app guide](docs/adding-an-app.md) to add features. A new app is private until its owners open it to people in its Settings.

## Before submitting work

Use a branch and a pull request. The [contribution guide](CONTRIBUTING.md) walks through the process and lists the checks. Required CI must pass. The advisory AI reviewer is switched off for now, so review your own diff before asking for review. Merging into `main` runs the shared release pipeline for all apps. Maintainers handle production settings and database changes.

This repository is public. Keep member records, client data and credentials out of code, screenshots, issues and AI prompts. Read [data boundaries](docs/data-boundary.md).

Found a security problem? Report it privately as described in the [security policy](SECURITY.md), not in a public issue.

Code is licensed under [MIT](LICENSE). See [brand assets](docs/brand-assets.md) for asset provenance.
