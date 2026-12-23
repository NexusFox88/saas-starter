# Next.js SaaS Starter with team analytics

An owner signs in and sees the team's activity by action. A member sees their personal activity only. The totals come from the starter's PostgreSQL activity log, including the sign-in you just performed.

![Activity for a team owner](analytics/team-1440.png)

This is a **FlashBoard-maintained integration** with [nextjs/saas-starter at 6e33e58](https://github.com/nextjs/saas-starter/tree/6e33e58b1e553a41fe22e6b941a7229a002de361). The upstream project has no affiliation with this example. The original MIT license and history are preserved. The example uses Next.js 16, React 19, the upstream password sign-in and Drizzle membership tables, and the [FlashBoard TypeScript client](https://www.npmjs.com/package/@flash_board/client).

## Run on your laptop

Use Node.js 24, pnpm 11.29.1 and Docker Compose v2. Start in a fresh checkout without environment files. Installation uses npm and GHCR. You do not need a Stripe account, an agent subscription or a database account.

```sh
git clone -b flashboard-activity --single-branch https://github.com/NexusFox88/saas-starter.git activity-demo
cd activity-demo
pnpm install --frozen-lockfile --ignore-scripts
pnpm exec playwright install chromium
pnpm analytics:test
pnpm analytics:start
```

Open the printed loopback address. Sign in with a fixture account and the local password `sample-only`. Go to **Dashboard → Activity** at `/dashboard/activity`. Use a fresh browser context for each login. Each new sign-in creates another event.

| First login on a fresh database | Role | Expected team data |
| --- | --- | --- |
| ada@example.invalid | Acme owner | 4 events including two account updates |
| ben@example.invalid | Beta owner | 2 events, no account updates |
| cam@example.invalid | Acme member | No team summary, HTTP 403 |

**Show table** reuses the same response. The automated test also downgrades Ada after sign-in. A fresh request is denied and the chart disappears on reload. Press Ctrl+C to remove this run's containers and volumes. If interrupted by a hard kill, use `node analytics/run.mjs --cleanup PROJECT` with the printed project ID.

## Follow the data

1. [Setup](analytics/run.mjs) builds the Next.js app, starts a disposable PostgreSQL 17 instance and the published FlashBoard service, applies the starter's original migration and seeds local accounts. Billing, registration, invitations and account edits are outside the fixture. The application database role can read the login tables and append activity.
2. [Provisioning](analytics/provision.mjs) registers only team_id and action. The reporting login cannot read user IDs, email addresses, IP addresses or password hashes. The Next.js process receives a connection-scoped issuer with embed permissions.
3. [The route](app/api/team-activity/route.ts) reads the signed login cookie, requires exactly one current owner membership and rejects query parameters. It creates a constrained viewer, runs the saved chart, and revokes access in a finally block. No BI token is sent to the browser.
4. [The chart](app/%28dashboard%29/dashboard/activity/team-activity.tsx) receives only action names and counts. [The browser test](analytics/verify.mjs) signs in through the real forms and compares those totals to SQL.

This fixture runs on loopback with synthetic records. Its issuer expires after one hour. Restart for a new run. Before deploying a real integration, replace fixture accounts, configure secrets and HTTPS, implement access-change notifications for already displayed data, and review the membership policy for your app. This example rechecks permissions on requests, focus and reload.

[How to query governed metrics](https://nexusfox88.github.io/FlashBoard/headless-embedded-analytics/) · [How viewer revocation works](https://nexusfox88.github.io/FlashBoard/multi-tenant-analytics/) · [FlashBoard license for the fixture](analytics/LICENSE)

[Original starter documentation](UPSTREAM.md)
