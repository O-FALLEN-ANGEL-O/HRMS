# Deploying HR+ to Cloudflare

HR+ runs as one Cloudflare Worker with a D1 database and the Workers AI binding. Everything fits in the free plan, and setup works from a phone browser. You never create or copy an API token.

The app sets up its own database: on first run it applies any pending migrations from `drizzle/migrations` and loads the demo company if the database is empty. So the database only has to exist; Cloudflare's built-in deploy token doesn't need D1 permissions.

## One-time setup

### 1. Create the database

dash.cloudflare.com → Storage & databases → D1 SQL database → Create → name it `hrplus` → Create. Put its Database ID into `database_id` in `wrangler.jsonc` and push to `master`.

### 2. Connect the repo

Workers & Pages → Create → Import a repository → connect GitHub and pick `O-FALLEN-ANGEL-O/HRMS`. Then:

| Setting           | Value                                             |
| ----------------- | ------------------------------------------------- |
| Project name      | `hr-plus` (must match `name` in `wrangler.jsonc`) |
| Production branch | `master`                                          |
| Build command     | `npx opennextjs-cloudflare build`                 |
| Deploy command    | `npx opennextjs-cloudflare deploy`                |

Save and deploy. Every push to `master` redeploys.

### 3. Add the domain

Open the `hr-plus` Worker → Settings → Domains & Routes → Add → Custom domain → `hr.praxel.space`. Cloudflare creates the DNS record and certificate.

## Check it

- Open https://hr.praxel.space. The first load takes a few seconds while the demo company is created.
- Sign in as Rohan and clock in.
- Ask the HR assistant a question: the source chip should say "Workers AI".
- The Worker's cron `30 20 * * *` (02:00 IST) resets the demo data nightly. Set the `DEMO_MODE` variable to `false` to keep data.

## Updating the schema

Edit `src/db/schema.ts`, run `npm run db:generate` (it also regenerates `src/db/migrations.gen.ts`), commit both, push. The app applies the new migration on its next request. `wrangler d1 migrations apply` uses the same `d1_migrations` table, so either way works.

## Deploying by hand

```bash
npx wrangler login
npm run deploy
```

## Vercel

The old Vercel project (hrms-five-alpha.vercel.app) can't run this version, which needs Cloudflare's runtime. Disconnect the repo in Vercel (or delete the project) once the Cloudflare deploy is up.

## Pay engine (Rust → WebAssembly)

Compa-ratios, merit guidelines, budgets and fairness flags come from `rust/comp`, compiled to
`src/lib/comp/comp.wasm` (server, imported by `worker.ts`) and `public/comp.wasm` (browser).
The compiled file is committed, so Cloudflare builds don't need Rust. After changing the Rust code:

```sh
rustup target add wasm32-unknown-unknown   # once
npm run test:rust
npm run wasm
```

## Rate limits and optional Redis

Edge rate limits are configured in `wrangler.jsonc` under `ratelimits` (Cloudflare Rate Limiting bindings) and enforced in `src/edge/guard.ts`. Tune the numbers there.

Redis is optional. To use it (global, exact counters and one shared cache across data centres), create an Upstash Redis database and add two secrets:

```sh
npx wrangler secret put UPSTASH_REDIS_REST_URL
npx wrangler secret put UPSTASH_REDIS_REST_TOKEN
```

Without them HR+ uses Cloudflare's Cache API and Rate Limiting bindings, which need no setup.

Contact address used across the app, legal pages, `security.txt`, email reply-to and error pages: contact@praxel.space (`OPERATOR.email` in `src/lib/legal.ts`).

## When a deploy goes wrong

1. **Roll back first, fix second.** In the Cloudflare dashboard open Workers → hr-plus → Deployments and pick "Rollback" on the last good version, or run `npx wrangler rollback`. It takes seconds and doesn't touch data.
2. **Migrations only ever add.** Every migration adds tables or columns (CI and review check for `DROP` and table rebuilds), so the previous version still runs against the newer database after a rollback.
3. **Data mistakes:** see "Restoring data" below. Practise on a copy first.
4. **Know it broke:** `.github/workflows/smoke.yml` checks the live site after every deploy and every 6 hours. GitHub emails you when it fails. Run it yourself with `node scripts/smoke.mjs`.
5. **Logs:** Workers observability is on, so request logs and `console.error` from actions are in Workers → hr-plus → Logs.

## Restoring data

**What's switched on (nothing to turn on, no extra cost):**
- Each company's database (a Durable Object) keeps every change for **30 days**: any minute in that window can be read back or restored.
- The shared control database (D1 `hrplus`: company list, billing, directory) has **Time Travel**: 7 days on the Workers Free plan, 30 days on Workers Paid.

**Practise (do this once now, then every few months):**

```sh
npm i -g cf && cf login          # Cloudflare CLI 1.2+, for company snapshots
npx wrangler login
node scripts/restore-drill.mjs <company-id> 2026-12-30T10:15:00Z
```

It reads the live data only: a snapshot of that company at that minute goes into a new file under `drill/`, and the control database is copied to `hrplus-drill`, changed, and the copy restored to before the change. It times each step and writes `drill/REPORT.md`. Wrangler asks you to confirm before loading and restoring the copy. Afterwards: `npx wrangler d1 delete hrplus-drill`, and delete `drill/` (it holds real data; it's git-ignored).

Company ids are in D1: `npx wrangler d1 execute hrplus --remote --command "SELECT id, name FROM orgs"`.

**For real (this overwrites live data):**

- **One company** (someone deleted a lot by mistake): first set a long random operator key once, `npx wrangler secret put OPS_KEY` (32+ characters; the route doesn't exist until it's set). Then

  ```sh
  curl -X POST https://hr.praxel.space/__ops/restore \
    -H "Authorization: Bearer $OPS_KEY" -H "content-type: application/json" \
    -d '{"orgId":"<id>","confirm":"<id>","at":"2026-12-30T10:14:00Z"}'
  ```

  The reply has an `undo` bookmark. Keep it: sending `{"orgId":"<id>","confirm":"<id>","bookmark":"<undo>"}` reverses the restore. Everything that company did after that minute is gone, so export it first if you can (`cf durable-objects export --worker hr-plus --class OrgDatabase --name <id>`). Delete `OPS_KEY` afterwards (`npx wrangler secret delete OPS_KEY`).
- **The control database:** `npx wrangler d1 time-travel restore hrplus --timestamp=2026-12-30T10:14:00Z`. Note the "previous bookmark" it prints; restoring to it undoes this.

Record each drill's date and times in docs/LAUNCH_CHECKLIST.md.

## Leaked or old keys

Secrets live only in Cloudflare (`wrangler secret put`), never in the repo. If one leaks: create a new key at the provider (Resend, Upstash), `npx wrangler secret put NAME`, then delete the old key at the provider. Company API keys are hashed in the database; an admin can revoke one in Settings → Integrations and make a new one.

## Billing (Razorpay)

Paid plans stay off until these are set. Until then "Upgrade" tells admins to email contact@praxel.space.

1. Create a Razorpay account and complete KYC (needed for live payments and GST invoices).
2. In Razorpay → Subscriptions → Plans, create per-unit plans (the quantity is the number of people):
   - `₹99` monthly, and `₹990` yearly (12 months for the price of 10), currency INR, GST 18% added.
   - Optional for companies outside India: `$2` monthly and `$20` yearly in USD (needs international payments switched on).
3. Razorpay → Settings → Webhooks: add `https://hr.praxel.space/api/billing/razorpay` with a secret, events `subscription.*`.
4. Add the keys to the Worker:
   ```bash
   npx wrangler secret put RAZORPAY_KEY_ID
   npx wrangler secret put RAZORPAY_KEY_SECRET
   npx wrangler secret put RAZORPAY_WEBHOOK_SECRET
   npx wrangler secret put RAZORPAY_PLAN_INR_MONTHLY   # plan_...
   npx wrangler secret put RAZORPAY_PLAN_INR_YEARLY
   # optional: RAZORPAY_PLAN_USD_MONTHLY, RAZORPAY_PLAN_USD_YEARLY
   ```
5. Test with Razorpay's test keys first: upgrade from Settings → Plan & billing, pay with a test card, and check the plan turns to Growth.

Seats follow each company's active headcount every night (never below 11), changing at the next renewal.

## Human check (Turnstile)

Cloudflare dashboard → Turnstile → add hr.praxel.space. Then `npx wrangler secret put TURNSTILE_SECRET` and add `"TURNSTILE_SITE_KEY": "0x..."` under `vars` in `wrangler.jsonc`. Sign-up and the contact form show the check once both are set.
