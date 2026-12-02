# Build with AI previews

Synthetic local browser previews of the **Build with AI** page (`/connect-ai`, called **Connect your AI** until November 30, 2026), with both of its folded parts opened, captured by `platform/tests/e2e/connect-ai.spec.ts` at desktop (1280px) and mobile (390px) widths. No production member data or credentials appear.

- [Desktop](desktop.png)
- [Mobile](mobile.png)
- [The walkthrough, desktop](tour-desktop.png) and [mobile](tour-mobile.png): its second step, with ChatGPT chosen

Reproduce with `pnpm test:e2e`; captures are written to the test results directory. These screenshots verify the guidance page, not live Cloudflare OAuth sign-in.
