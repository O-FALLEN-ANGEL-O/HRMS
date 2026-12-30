# HR+ launch checklist

This file tracks HR+ against the standard launch checklist: legal, security, performance, SEO, product readiness, accessibility, and design.

Key: ✅ done · ➖ not applicable · ⏳ open (the note says who owns it and why).

Last reviewed: 2026-12-13.

## 1. Legal and trust

| Item                                    |     | Notes                                                                                                                                                                                                                                                    |
| --------------------------------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Terms of service                        | ✅  | `/terms`. Covers preview pricing, liability, payroll disclaimer, governing law (India, Karnataka courts).                                                                                                                                                |
| Privacy policy                          | ✅  | `/privacy`. Covers roles (company = controller, HR+ = processor), data held, lawful basis, subprocessors, retention, rights, breach handling, under-18s.                                                                                                 |
| GDPR / DPDP Act / local laws named      | ✅  | GDPR, UK GDPR and India's DPDP Act 2023 are named.                                                                                                                                                                                                       |
| Cookie policy and consent               | ✅  | `/cookies`. Only essential and preference storage is used, so no banner is needed.                                                                                                                                                                       |
| Marketing consent                       | ➖  | HR+ sends no marketing messages.                                                                                                                                                                                                                         |
| Data retention defined and enforced     | ✅  | Assistant questions: 30 days. Sign-in failures: 24 hours. Sessions: 14 days or the browser session. Old rows are deleted in code.                                                                                                                        |
| Data deletion                           | ✅  | Settings → Your data → Delete company. The admin must type the company name to confirm.                                                                                                                                                                  |
| Data export (right of access)           | ✅  | Company export (admin only): `/api/export`. Personal export (everyone): `/api/export/me`, also in the account menu. Secrets are never included.                                                                                                          |
| Processing agreements and subprocessors | ✅  | Cloudflare is listed as the only subprocessor. ⏳ Prajwal: accept Cloudflare's DPA in the dashboard.                                                                                                                                                     |
| Third-party disclosure                  | ✅  | Covered in the privacy policy.                                                                                                                                                                                                                           |
| Security page and `security.txt`        | ✅  | `/security` and `/.well-known/security.txt`.                                                                                                                                                                                                             |
| Breach procedure                        | ✅  | Notify admins within 72 hours, plus authorities as required (CERT-In, GDPR). ⏳ Prajwal: write the internal runbook (who does what).                                                                                                                     |
| Intellectual property and images        | ✅  | Own code. No stock or copyrighted images. Fonts are OFL (Bricolage Grotesque, Instrument Sans).                                                                                                                                                          |
| Open-source licences                    | ⏳  | The automated licence scan was blocked in this session. Run `npx license-checker --production --summary` locally.                                                                                                                                        |
| Payments and refunds                    | ✅  | Free up to 10 people; Growth ₹99/person/month + GST ($2 outside India). Terms cover renewal, cancel-at-period-end, seat changes only at renewal, 30-day refund on the first payment, GST invoices. Razorpay listed as a processor in the privacy policy. |
| Business details                        | ✅  | Operator, place and contact link are in the footer and on every legal page.                                                                                                                                                                              |
| No fake reviews or unsupported claims   | ✅  | The demo company is labelled fictional. There are no testimonials.                                                                                                                                                                                       |
| Form consent                            | ✅  | Sign-up links the Terms and Privacy policy.                                                                                                                                                                                                              |
| Lawyer review                           | ⏳  | Prajwal: have the legal text reviewed before taking paying customers.                                                                                                                                                                                    |

| Selfie, geofence and push disclosure | ✅ | Privacy policy names what's collected, who sees selfies (self, manager, People team), no face recognition, push services as carriers. |

### 1a. The 20 "before your app gets you sued" checks

| Check | Status | Note |
| --- | --- | --- |
| Privacy policy | ✅ | `/privacy`; names a grievance officer for India; dated 30 Dec 2026. |
| Terms of service | ✅ | `/terms`; India law, Karnataka courts. |
| Refund policy | ✅ | `/refunds`; linked from pricing, billing, terms and the footer. |
| Cookie policy | ✅ | `/cookies`; lists every cookie and browser item, plus Turnstile's token. |
| Cookie consent | ➖ | Only essential and preference storage; cookieless analytics. A banner comes first if that ever changes. |
| No pre-ticked boxes | ✅ | Only "Remember me" is ticked (a convenience, not consent); terms are a link, not a box. |
| Only needed data | ✅ | Sign-up's country, size and industry pick the payroll and leave presets. |
| Third-party SDKs | ✅ | Cloudflare Web Analytics and Turnstile, both in the privacy policy; nothing else loads. |
| No dark patterns | ✅ | Cancel is one button in Settings → Plan & billing; no fake urgency; data never locked. |
| No hidden fees | ✅ | "+18% GST" on pricing and in the calculator; trial-ending email; renewal in the terms. |
| No fake reviews | ✅ | No testimonials anywhere. |
| Claims you can prove | ✅ | No uptime figures, certifications, "best" or customer counts. |
| Alt text, contrast, keyboard | ✅ | Design checks; `/accessibility` statement with known gaps and a contact. |
| Business details | ⏳ | Name, place and email shown. Prajwal: add a GST or registration number if registered, and a full postal address for marketing email. |
| Parental consent | ➖ | Workplace tool for adults; privacy policy says not for anyone under 18. |
| Unsubscribe link | ✅ | Tip emails carry a one-click link and List-Unsubscribe headers; opted-out people never get another (`src/lib/unsubscribe.ts`, tested). |
| Licensed images | ✅ | Own screenshots; open-licence fonts. |
| Data deletion | ✅ | Download my data, admin export, delete company; 30-day reply; backups gone within 30 days. |

## 2. Security

| Item                                                                     |     | Notes                                                                                                                                                                              |
| ------------------------------------------------------------------------ | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Secrets server-only, none in git or JS                                   | ✅  | Bindings come from Cloudflare. There are no API keys in the repo.                                                                                                                  |
| Tenant isolation                                                         | ✅  | Each company has its own Durable Object database. A company id from a cookie, link or API key must exist in the D1 registry, so forged ids can't reach or create a database.       |
| Server-side auth and authorization on every action and route             | ✅  | `requireUser`/`requireRole` plus per-record checks (`canApproveFor`, document access).                                                                                             |
| Input validation, parameterised queries                                  | ✅  | Zod on every action. Drizzle parameterises all queries.                                                                                                                            |
| XSS                                                                      | ✅  | React escapes output. The only raw HTML is JSON-LD, with `<` escaped.                                                                                                              |
| CSRF                                                                     | ✅  | Server Actions check Origin. Cookies are SameSite=Lax. The JSON API needs a preflight.                                                                                             |
| Password hashing                                                         | ✅  | PBKDF2-SHA256.                                                                                                                                                                     |
| Login rate limit and lockout                                             | ✅  | 8 failures per email or 40 per IP in 15 minutes locks sign-in.                                                                                                                     |
| No user enumeration                                                      | ✅  | Same message and timing whether or not the account exists (an unknown email is still hashed against a dummy).                                                                      |
| Reset links expire and are single-use; sessions reset on password change | ✅  |                                                                                                                                                                                    |
| Secure cookies                                                           | ✅  | HttpOnly, Secure, SameSite=Lax, with expiry.                                                                                                                                       |
| Upload restrictions                                                      | ✅  | Extension allowlist, magic-byte check, 8 MB limit, stored type set by the server, served sandboxed with nosniff.                                                                   |
| Security headers                                                         | ✅  | CSP, HSTS (preload), nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, COOP.                                                                                          |
| HTTPS                                                                    | ✅  | Cloudflare custom domain plus HSTS.                                                                                                                                                |
| No exposed source maps, debug tools or verbose errors                    | ✅  | `productionBrowserSourceMaps: false`. `run()` hides internals. The error page shows only a reference ID.                                                                           |
| Rate limit sign-up                                                       | ✅  | 5 per hour per IP.                                                                                                                                                                 |
| Bot protection on sign-up                                                | ✅  | Cloudflare Turnstile on sign-up and the contact form, switched on by `TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET` (DEPLOY.md). Rate limits stay on either way.                        |
| Payment amounts set on the server, signed webhooks                       | ➖  | No payments yet.                                                                                                                                                                   |
| AI: prompt injection, scope, cost caps                                   | ✅  | Sources are treated as data. Facts are filtered by role. 60 questions per hour. Pip can't take actions.                                                                            |
| Audit log                                                                | ✅  | Settings → Activity.                                                                                                                                                               |
| Monitoring and logs                                                      | ✅  | Workers observability is on. ⏳ Prajwal: set up Cloudflare notifications for error spikes.                                                                                         |
| Backups and restore                                                      | ✅  | Durable Object SQLite has 30-day point-in-time recovery. Full export is also available.                                                                                            |
| Encryption at rest                                                       | ✅  | Provided by Cloudflare.                                                                                                                                                            |
| Dependency scan                                                          | ✅  | Dependabot on (npm weekly, cargo and Actions monthly) in `.github/dependabot.yml`. ⏳ Prajwal: enable Dependabot alerts in the repo's security settings.                           |
| Email verification                                                       | ✅  | Admins confirm their email from a link (banner until done). Delivery needs RESEND_API_KEY + EMAIL_FROM; until then emails sit in the outbox (Settings → Approvals & integrations). |

| Selfie access | ✅ | `/api/selfie/[id]` checks self, manager or People team; stored as small JPEG (≤80 KB), content-type pinned. Camera allowed only for same origin (Permissions-Policy). |
| Push keys | ✅ | VAPID key pair generated once and stored in D1; payloads encrypted (RFC 8291); dead subscriptions removed on 404/410. |

## 2b. Attacker's checklist

Everything below was tried against a local build as a hacker would, with `scripts/security/attack.cjs` (75 checks, all passing). Run it again before every launch and after any change to auth, actions or API routes. Never point it at production.

| Attack                                                                                                    |     | Result                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No account: open app pages, APIs, files                                                                   | ✅  | Pages redirect to sign-in. APIs answer 401.                                                                                                                                                                                                                                |
| Public API with no key, a fake key or another company's id                                                | ✅  | 401, never a 500.                                                                                                                                                                                                                                                          |
| Call a server action with no account (action ids are in the JS bundle)                                    | ✅  | Refused.                                                                                                                                                                                                                                                                   |
| Forged session cookie (`fakeorg.xxx`, `demo.000`, path tricks)                                            | ✅  | Sign-in. Unknown companies are rejected before any database is touched (fixed: they used to create an empty database).                                                                                                                                                     |
| Made-up company in calendar, invite and verify links                                                      | ✅  | 404 or "link expired", no 500.                                                                                                                                                                                                                                             |
| Employee opens other people's payslips, documents and selfies by id (IDOR)                                | ✅  | Not found.                                                                                                                                                                                                                                                                 |
| Employee downloads company export, people, payroll, bank or tax CSVs                                      | ✅  | 403. Leave CSV holds only their own rows.                                                                                                                                                                                                                                  |
| Employee views the CEO's profile                                                                          | ✅  | No salary.                                                                                                                                                                                                                                                                 |
| Employee calls admin-only actions directly (access link = account takeover, payroll, settings, delete...) | ✅  | Every one refused.                                                                                                                                                                                                                                                         |
| Hand-made forms to admin actions (create API key, change company, add an admin, change roles)             | ✅  | Refused.                                                                                                                                                                                                                                                                   |
| Mass assignment: extra `role`, `compAccess`, `managerId` fields in "my details"                           | ✅  | Ignored. Bank and tax ids go to HR for review, so payroll can't be redirected.                                                                                                                                                                                             |
| Approve your own leave, cancel someone else's                                                             | ✅  | Refused.                                                                                                                                                                                                                                                                   |
| HR without pay access previews a letter template with `{{salary.annual}}`                                 | ✅  | Refused (fixed: the preview used to show anyone's salary).                                                                                                                                                                                                                 |
| CSRF: real admin session, request from another site                                                       | ✅  | Blocked by the Origin check.                                                                                                                                                                                                                                               |
| Stored XSS in comments and posts, opened by an admin                                                      | ✅  | Rendered as text. Post photos must be JPEG or WebP. Uploaded files are served as attachments with `CSP: sandbox`.                                                                                                                                                          |
| SQL injection in search                                                                                   | ✅  | Parameterised.                                                                                                                                                                                                                                                             |
| Secret files: `.env`, `.dev.vars`, `.git`, `wrangler.jsonc`, `package.json`, source, path traversal       | ✅  | 404. No source maps.                                                                                                                                                                                                                                                       |
| Clickjacking, MIME sniffing, referrer leaks                                                               | ✅  | CSP `frame-ancestors`, nosniff, Referrer-Policy. No `x-powered-by`. No dead Permissions-Policy features (`interest-cohort` removed).                                                                                                                                       |
| Reuse a cookie after sign-out                                                                             | ✅  | Session deleted on the server.                                                                                                                                                                                                                                             |
| Password guessing                                                                                         | ✅  | Locked out.                                                                                                                                                                                                                                                                |
| Timing attack to find which emails have accounts                                                          | ✅  | Unknown emails are hashed too (fixed).                                                                                                                                                                                                                                     |
| Host header injection into password-reset links                                                           | ✅  | Email links always use hr.praxel.space (or localhost in dev), never the Host header (fixed).                                                                                                                                                                               |
| SSRF through webhooks (localhost, private ranges, `169.254.169.254`, IPv6, decimal IPs, redirects)        | ✅  | Refused. Redirects aren't followed (fixed). Unit tested in `src/lib/webhooks.test.ts`.                                                                                                                                                                                     |
| Internal helpers exposed as server actions (anything exported from a `"use server"` file is public)       | ✅  | Helpers that take ids from the caller moved out (`sendVerification`, `rulesFor`).                                                                                                                                                                                          |
| AI assistant asked for other people's data                                                                | ✅  | Its context holds only the asker's own records, filtered by role.                                                                                                                                                                                                          |
| Screenshots and dev tools                                                                                 | ✅  | Can't be blocked by any website. The console shows a scam warning and screenshot keys show a privacy notice.                                                                                                                                                               |
| Session tokens stored hashed                                                                              | ✅  | The database keeps a SHA-256 of each session id (`h:` prefix), so a copy of it can't be used to sign in. Old raw rows still work until they expire (14 days). The live socket also checks the company exists before opening. Unit tested in `src/lib/session-key.test.ts`. |
| Bot protection on sign-up                                                                                 | ✅  | Cloudflare Turnstile on sign-up and the contact form, switched on by `TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET` (DEPLOY.md). Rate limits stay on either way.                                                                                                                |

## 2c. Pen-test list (20 ways a stranger hacks a vibecoded app)

| Attack                                    |     | Result in HR+                                                                                                                                       |
| ----------------------------------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP/2 Rapid Reset                        | ✅  | Handled by Cloudflare's edge before the Worker.                                                                                                     |
| Long usernames (bcrypt's 72-byte cut-off) | ✅  | PBKDF2, no truncation. Passwords capped at 200 characters on every form, sign-in included, so huge inputs can't burn CPU.                           |
| SAML bypass                               | ➖  | No SAML.                                                                                                                                            |
| nOAuth email spoof                        | ➖  | No "Sign in with Microsoft/Google". Emails are unique per company and set by HR.                                                                    |
| GraphQL aliases                           | ➖  | No GraphQL.                                                                                                                                         |
| 2FA code replay                           | ✅  | Fixed: the 30-second step of the last accepted code is stored (`employees.totp_last_step`, migration 0008), so a used code is refused. Unit tested. |
| ReDoS                                     | ✅  | No user input goes through nested-quantifier regexes. Bodies are size-capped at the edge.                                                           |
| JWT alg confusion                         | ➖  | No JWTs. Sessions are random ids stored hashed.                                                                                                     |
| Request smuggling                         | ✅  | Cloudflare terminates HTTP. The Worker never parses raw HTTP.                                                                                       |
| Cache poisoning                           | ✅  | Pages and APIs are `private, no-store` with `Vary: Cookie`. The app cache is keyed by internal names, never by request headers.                     |
| Spoofed IP header                         | ✅  | Rate limits use `cf-connecting-ip`, set by Cloudflare. `X-Forwarded-For` is never trusted.                                                          |
| Views bypass RLS                          | ➖  | No shared Postgres. Each company has its own database, and every query runs after a role check.                                                     |
| `Math.random` tokens                      | ✅  | Tokens, session ids, invite and reset links use `crypto.getRandomValues`. `Math.random` only picks avatar colours.                                  |
| Timing attack                             | ✅  | Unknown emails are hashed too. Tokens are looked up by hash.                                                                                        |
| Padding oracle                            | ➖  | No CBC encryption.                                                                                                                                  |
| Prototype pollution                       | ✅  | No deep merges of user JSON. Letter templates only fill their own fields (`Object.hasOwn`), so `{{constructor}}` stays as typed.                    |
| Template injection                        | ✅  | Templates are plain `{{field}}` replacement, never evaluated.                                                                                       |
| XXE file read                             | ➖  | No XML parsing.                                                                                                                                     |
| WebSocket hijack                          | ✅  | The live socket checks `Origin`, needs a valid session and a registered company.                                                                    |
| Unicode lookalike accounts                | ✅  | Emails are validated as ASCII and lower-cased everywhere they are stored (sign-up, invites, imports, hires).                                        |

## 2d. Bad networks and odd timing

| Case                        |     | What happens                                                                                                                                                       |
| --------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Wi-Fi to data, signal drops | ✅  | Offline banner. A save that never reached the server shows "Couldn't reach HR+ … Nothing was saved" in the form, keeping what was typed. "Back online" toast.      |
| Slow 3G                     | ✅  | After 6 seconds a form says "Still saving… please don't press Save again". Pages stream with skeletons.                                                            |
| Hotel Wi-Fi blocks the API  | ✅  | Same as offline: clear message, form kept, network-specific error page ("Out of signal") instead of a generic crash.                                               |
| API takes 30 seconds        | ✅  | Forms keep working and say so. The assistant gives up on the model after 12 s to start / 30 s total and answers from the rules.                                    |
| AI provider down            | ✅  | Rules-based answers with sources.                                                                                                                                  |
| Same request twice          | ✅  | Buttons disable while saving. Leave checks for overlaps, corrections for duplicates, expenses refuse an identical claim within 10 minutes, approvals check status. |
| Login expires mid-form      | ✅  | The form says "You were signed out. Sign in again in another tab, then save", instead of jumping to sign-in and losing the text.                                   |
| Image never loads           | ✅  | Avatars are drawn from initials. Photos have alt text.                                                                                                             |
| Error, blank screen         | ✅  | Every route has an error page with "Try again".                                                                                                                    |
| Push to a deleted post      | ✅  | Friendly 404 world, not a crash.                                                                                                                                   |
| No signal after paying      | ➖  | No payments in the app.                                                                                                                                            |

## 2a. Rate limits, abuse and caching

- [x] Edge guard in `worker.ts` (`src/edge/guard.ts`) runs before Next.js or any database: methods other than GET/HEAD/POST/OPTIONS refused (PUT/PATCH/DELETE only under /api), bodies over 10 MB → 413, URLs over 2 KB path / 4 KB query → 413, scanner probes (`.env`, `.git`, `wp-admin`, `*.php` and so on) → instant 404.
- [x] Cloudflare Rate Limiting bindings (in-memory per location, free, no extra requests): per IP ceiling 2000/min; pages 600/min per session; form submits 120/min; sign-in, sign-up, demo and invite 60/min per IP (offices share an IP; brute force is stopped by the per-email and per-IP lockouts); public API 120/min per key; assistant, exports, CSV and selfies 20/min. Over the limit → branded 429 page with Retry-After.
- [x] Per-person limits on spammable actions (`src/lib/ratelimit.ts`): posts, pay proposals, letters, tickets, course creation, reminders, AI drafts 6/min; comments, reactions, votes, wishes, kudos, uploads, signatures 30/min. Existing: sign-in 8 per email / 40 per IP per 15 min with lockout, sign-up 5/hour per IP, resets share the sign-in throttle, assistant hourly cap.
- [x] Shared cache (`src/lib/cache.ts`) for company settings and offices (read on every page): 30 s, purged on every save. Redis optional.
- [x] Redis optional (Upstash REST, `src/lib/redis.ts`): set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` secrets for global exact action limits and one shared cache; 800 ms timeout and fallback so Redis can't take the app down.
- [ ] ⏳ Prajwal: on Cloudflare, turn on Bot Fight Mode and a WAF rate-limiting rule for `/login` as a second layer (dashboard → Security).

## 3. Performance

| Item                               |     | Notes                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edge and CDN                       | ✅  | Workers with Smart Placement. Static assets come from Cloudflare's CDN.                                                                                                                                                                                                                                                       |
| Database close to compute, indexed | ✅  | The Durable Object sits next to its data. Hot columns are indexed.                                                                                                                                                                                                                                                            |
| No N+1 queries                     | ✅  | Joins and batch queries are used.                                                                                                                                                                                                                                                                                             |
| Loading skeletons                  | ✅  | `(app)/loading.tsx`.                                                                                                                                                                                                                                                                                                          |
| Code splitting and minification    | ✅  | Handled by Next and Turbopack.                                                                                                                                                                                                                                                                                                |
| Images compressed                  | ➖  | The app has no raster images except the OG image, which is a 115 KB PNG.                                                                                                                                                                                                                                                      |
| Pagination of large lists          | ✅  | Directory renders in pages with "Show more"; activity log, feed and payroll lists are paged on the server.                                                                                                                                                                                                                    |
| Lighthouse and Core Web Vitals     | ⏳  | Local run on /login (Dec 2026): performance 89, accessibility 95 → contrast fixed (muted text darkened to ≥4.5:1 in all light themes), best practices 100, SEO 100; CLS 0, TBT 190 ms, simulated-mobile LCP 3.4 s (display font). Re-run on hr.praxel.space; consider subsetting the display font if field LCP is over 2.5 s. |

## 4. SEO

| Item                                    |     | Notes                                                                                                                                                                                                                                                                            |
| --------------------------------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Titles and descriptions on public pages | ✅  |                                                                                                                                                                                                                                                                                  |
| og:image and Twitter card               | ✅  | `/og.png`.                                                                                                                                                                                                                                                                       |
| `sitemap.xml` and `robots.txt`          | ✅  | Sitemap has `lastModified` per page. robots.txt allows public pages and blocks the app, with explicit rules for AI crawlers (GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-SearchBot, Claude-User, PerplexityBot, Perplexity-User, Google-Extended, Applebot-Extended). |
| Canonical URLs                          | ✅  |                                                                                                                                                                                                                                                                                  |
| App pages noindex                       | ✅  | `(app)` layout and invite pages.                                                                                                                                                                                                                                                 |
| Schema markup                           | ✅  | One JSON-LD graph on the landing page: Person (maker), WebSite, SoftwareApplication (featureList, dateModified, offer), FAQPage. Validated by parsing the rendered page.                                                                                                         |
| One h1 per page                         | ✅  |                                                                                                                                                                                                                                                                                  |
| Favicon and apple-touch-icon            | ✅  |                                                                                                                                                                                                                                                                                  |
| Custom 404                              | ✅  |                                                                                                                                                                                                                                                                                  |
| `llms.txt` and `llms-full.txt`          | ✅  | Markdown summaries for AI assistants (llmstxt.org): what HR+ is, key pages, policies, contact, full feature list and FAQ.                                                                                                                                                        |
| GEO (answers for AI search)             | ✅  | One source of public facts (`src/lib/site-facts.ts`) feeds the visible FAQ, the JSON-LD and llms.txt, so every answer engine sees the same specific, checkable statements (countries, pricing, who sees pay, where data lives). Update it when features change.                  |
| Visible FAQ on the landing page         | ✅  | 8 questions people actually ask, in plain sentences, matching the FAQPage markup.                                                                                                                                                                                                |
| Lighthouse SEO on `/`                   | ✅  | SEO 100, accessibility 100 (demo buttons now use their visible text; in-text links underlined), best practices 100.                                                                                                                                                              |
| Search Console and Bing Webmaster Tools | ⏳  | Prajwal: verify hr.praxel.space in both, submit the sitemap, and request indexing of `/`.                                                                                                                                                                                        |

## 5. Product readiness

| Item                                          |     | Notes                                                                                                                          |
| --------------------------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------ |
| Onboarding, sign-up, log-in, setup wizard     | ✅  |                                                                                                                                |
| Password reset                                | ✅  | Self-serve: “Forgot password?” emails a one-hour, single-use link (throttled, no enumeration). HR can still send access links. |
| Account and company deletion                  | ✅  |                                                                                                                                |
| Roles and permissions                         | ✅  | Admin, HR, manager, employee, recruiter.                                                                                       |
| Empty, loading, error and offline states      | ✅  | Includes the offline banner, app error page and 404.                                                                           |
| Success and error messages                    | ✅  | Toasts and inline alerts.                                                                                                      |
| Notifications                                 | ✅  | In-app.                                                                                                                        |
| Analytics                                     | ✅  | Cloudflare Web Analytics: cookieless, disclosed in privacy and cookie policies, allowed in CSP.                                |
| Crash reporting                               | ✅  | Workers observability logs.                                                                                                    |
| Responsive, no horizontal scroll, mobile menu | ✅  |                                                                                                                                |
| Clickable logo                                | ✅  |                                                                                                                                |
| Copyright year                                | ✅  | Computed.                                                                                                                      |
| Beta testers                                  | ⏳  | Prajwal.                                                                                                                       |
| Large lists                                   | ✅  | People directory shows 60 at a time; activity log is paged and filterable.                                                     |
| Phone navigation                              | ✅  | Bottom tab bar (Home, Time off, Pip, Approvals/Attendance, More sheet) below 1024px; every page checked at 390px.              |

## 5a. Pay confidentiality

| Item                           |     | Notes                                                                                                                                          |
| ------------------------------ | --- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| One pay rule everywhere        | ✅  | `src/lib/pay-access.ts`: self, managers above (company choice: none / direct / whole chain), HR with compensation access, admins. Unit tested. |
| Confidential people            | ✅  | Founders or the HR head: only admins and themselves; masked in payroll registers; payroll files with them need an admin.                       |
| HR without compensation access | ✅  | Can't see or set pay, run payroll, or download payroll files. Only admins grant access or make admins.                                         |
| Pay on screen                  | ✅  | Blurred until "Show pay"; opening someone else's pay is logged (Activity → Pay).                                                               |
| No amounts outside the app     | ✅  | Pay notifications send "You have a private update" by push and email.                                                                          |
| Letters with salary            | ✅  | Follow the pay rule, not the document rule; only compensation access can create them.                                                          |
| Analytics                      | ✅  | Payroll cost needs compensation access; managers only for teams of four or more.                                                               |

## 5a2. Announcements and feed

- [x] Every announcement has an audience (everyone, departments, offices, roles, team, named people); only they can open it, by link or API.
- [x] Recipients are resolved once at send time and stored, so read and acknowledgement tracking is exact.
- [x] In-app + push + email delivery; urgent overrides email opt-out; private heads-ups never broadcast.
- [x] Acknowledgement with "remind who hasn't" and a delivery report for author and HR.
- [x] Scheduled send and expiry; scheduled posts invisible to others until due.
- [x] Managers can only target their own team; employees post to everyone or their department.
- [x] Photos resized in the browser and served only to people who can see the post.
- [x] Privacy text mentions read tracking.

## 5a3. Raises, bands and merit reviews

- [x] Raises and promotions go through a fixed route: manager's manager, HR with compensation access, admin above 15% or for confidential pay. Nobody approves twice or approves their own proposal.
- [x] The person is told only after approval, privately (no amounts in push or email), with an increment or promotion letter that follows the pay visibility rule.
- [x] Approved future-dated changes wait for their effective date; new raises build on approved-but-not-yet-effective pay.
- [x] Pay bands per country with compa-ratio; people see their own band.
- [x] Merit review: budget per country, rating x compa-ratio guideline, live budget meter, fairness flags (above/below band, off guideline, rating inversion), release on one date; >15% raises need an admin to release.
- [x] One calculation engine (Rust → WASM) shared by browser and server; `npm run wasm` rebuilds it, `npm run test:rust` tests it, CI runs both test suites. CSP allows `'wasm-unsafe-eval'` only.

## 5a4. Timesheets, learning and letters

- [x] Timesheets: weekly project grid (phone: one day at a time), hours typed as 7.5 / 7:30 / 7h30, 24h-per-day cap on the server, copy last week, submit/recall, manager or HR approval (never your own), clocked hours shown alongside, locked once approved.
- [x] Projects: managers and HR create them; owners or HR edit and close; month hours per project.
- [x] Learning: courses with audience, due date, required flag, yearly renewal, auto-assign to joiners; completion with optional reflection; HR completion report and overdue reminders; managers see their team's overdue required training; home chip when training is due.
- [x] Letters: employment and address letters generated instantly from records (request text never changes the facts); salary, visa, NOC and experience letters issued by HR; salary letters need compensation access and follow pay visibility; 10 requests a day cap.
- [x] All three in Approvals and the nav badge, with feature switches in Settings (timesheets, learning).

## 5b. Errors, verification and loading

Every failure someone can hit gets a designed page, not a browser or host default.

| Item                                                  |     | Notes                                                                                                                                                            |
| ----------------------------------------------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One page per error family, in plain words             | ✅  | `src/lib/error3d/catalog.ts` covers 400–413, 429, 500–504, 520–526, 530, Cloudflare 1000–1200 and offline. Says what happened, who can fix it, what next.        |
| App errors                                            | ✅  | 404 (people globe), 500 (paper storm, "Try again" gathers it first), public and root error pages.                                                                |
| Worker exceptions                                     | ✅  | `worker.ts` catches them and serves `/errors/500` instead of Cloudflare's plain 1101 page.                                                                       |
| Maintenance mode                                      | ✅  | `MAINTENANCE=true` in the dashboard serves `/errors/maintenance` with 503 and Retry-After; `/?bypass=<MAINTENANCE_KEY>` lets the team in.                        |
| Cloudflare 5xx, 1xxx, WAF, IP block, rate limit pages | ⏳  | Static pages ready in `public/errors/cf-*.html` with the required tokens. Needs a Pro plan: Rules → Custom Errors → Error Pages, one URL per type. Prajwal.      |
| Human verification page                               | ⏳  | `/errors/cf-challenge` (badge being scanned, `::CAPTCHA_BOX::` in a card). Set as the Managed Challenge page once on Pro. Prajwal.                               |
| SSL, DNS and limit errors                             | ✅  | 525/526 padlock, 52x/DNS globe with the cut line, 429/1015/1027 hourglass, 1102/413 memory blocks.                                                               |
| Error pages work with the app down                    | ✅  | Static, self-contained (inline CSS and script, no outside requests, under 1.5 MB), served from assets that don't count against Worker limits.                    |
| Loading: skeleton first, animation only when slow     | ✅  | Page skeletons; after 0.9s the orbiting-team loader. Any form or long action (payroll run, finalize) over ~1s shows a "still working" card with moving steps.    |
| Motion feels made, not generated                      | ✅  | Real 3D with lighting, ink-style lines, depth of field, film grain, hand-held camera drift, pointer and phone-tilt control. One still frame with reduced motion. |
| Same look everywhere                                  | ✅  | Static and in-app pages share one engine, catalog and stylesheet; colours follow the active scheme.                                                              |
| Preview every page                                    | ✅  | `/errors/` lists them all; `/errors/preview?code=522` shows one. Regenerate with `npm run errors:build`.                                                         |

- [x] Navigation feedback (`src/components/nav-pending.tsx`): links don't prefetch (Workers request budget), so a click shows a progress bar within 80 ms and the destination's page-shaped skeleton within ~220 ms; the 3D team loader joins after ~1 s. Same-page changes (tabs, weeks) show only the bar.
- [x] Page-shaped skeletons (`src/components/skeletons.tsx`) for feed, attendance calendar, timesheets/shifts/merit planner tables, compensation/learning/letters/approvals lists, and a generic one for the rest; public pages get a full-screen loader after 250 ms.
- [x] Lazy loading: per-route code splitting; the assistant chat panel downloads only when opened; feed photos and selfies use `loading="lazy"`.

## 6. Accessibility

| Item                             |     | Notes                                                               |
| -------------------------------- | --- | ------------------------------------------------------------------- |
| Contrast                         | ✅  | All three colour schemes were chosen for WCAG AA in light and dark. |
| Status not shown by colour alone | ✅  | Status pills carry text labels.                                     |
| Keyboard, focus and skip link    | ✅  |                                                                     |
| Reduced motion                   | ✅  | Pip and the sign-in page respect it.                                |
| RTL                              | ✅  | Arabic.                                                             |

## 7. Design

| Item                                                     |     | Notes                                                                       |
| -------------------------------------------------------- | --- | --------------------------------------------------------------------------- |
| No purple-blue gradients or neon; tokens with one accent | ✅  | Marigold, Harbor and Grove schemes.                                         |
| Fonts                                                    | ✅  | Bricolage Grotesque and Instrument Sans, not Inter, Geist or Space Grotesk. |
| No sparkle icons for AI                                  | ✅  | Replaced with Pip and task-specific icons.                                  |
| Em dashes in UI copy                                     | ✅  | Removed from UI strings.                                                    |
| Glossy orbs on sign-in                                   | ➖  | Deliberate; requested from a reference design.                              |
| Lucide icons                                             | ⏳  | Kept for consistency. Swap to a custom set later if wanted.                 |

## 7a. Interaction craft (no AI-slop defaults)

| Pattern                                  |     | Where                                                                                                                                     |
| ---------------------------------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Dark mode wipe                           | ✅  | Appearance menu: the new theme spreads in a circle from the button (View Transitions). Instant with reduced motion.                       |
| Number odometer                          | ✅  | Dashboard and analytics stats roll up digit by digit when they scroll into view. Numbers already on screen at load don't flicker.         |
| Checkmark draw                           | ✅  | Approve/decline stamps a drawn check or cross before the row folds away.                                                                  |
| Delete collapse                          | ✅  | Approved rows and dismissed items collapse instead of vanishing.                                                                          |
| Toast stack                              | ✅  | Sonner stack, above the phone tab bar.                                                                                                    |
| Shrinks on scroll                        | ✅  | The phone tab bar tucks to icons while scrolling down, labels return on scroll up.                                                        |
| Floating pill and animated icons         | ✅  | The active tab has a sliding pill and the icon pops when it becomes active.                                                               |
| Doherty threshold (respond under 400 ms) | ✅  | Approvals, reactions and toggles update instantly and roll back if the server says no. Link clicks show the next page's skeleton at once. |
| Fitts's and Hick's laws                  | ✅  | Full-height tab targets, big primary buttons. Four tabs plus Pip, everything else under More.                                             |
| Rubber band past the edge                | ✅  | Bottom sheets drag with elastic resistance.                                                                                               |
| Reduced motion                           | ✅  | Every animation above has a `prefers-reduced-motion` fallback.                                                                            |
| Not done on purpose                      | ➖  | Swipe-between-tabs and swipe-back gestures conflict with the browser's own back swipe on phones. Left out.                                |

## 7b. Rust core

| Item                                     |     | Notes                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pay engine (compa-ratio, merit, budgets) | ✅  | `rust/comp/src/lib.rs`, unchanged.                                                                                                                                                                                                                                                                                            |
| Payroll and income tax                   | ✅  | `rust/comp/src/payroll.rs`: every payslip on the server is computed in Rust. The TypeScript reference stays for the first moments in the browser before the WASM loads. `core-parity.test.ts` checks both give identical results for all 5 country presets × 9 pay levels × proration × options × one-off pay and deductions. |
| CSV exports                              | ✅  | `rust/comp/src/csv.rs`: byte-identical to the reference, formula injection blocked, JavaScript number formatting matched.                                                                                                                                                                                                     |
| Working days (leave, timesheets)         | ✅  | `rust/comp/src/days.rs`, any weekend pattern plus holidays.                                                                                                                                                                                                                                                                   |
| Build                                    | ✅  | `npm run wasm`; `cargo test` runs in CI. One `.wasm` (≈160 KB) for server and browser.                                                                                                                                                                                                                                        |

## 7c. Cache policy

| Response                              | Cache-Control                                                                                                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hashed build files `/_next/static/*`  | `public, max-age=31536000, immutable`                                                                                                                                          |
| `/comp.wasm` (same name each deploy)  | `public, max-age=3600, stale-while-revalidate=86400`                                                                                                                           |
| Images, icons, `og.png`               | `public, max-age=86400, stale-while-revalidate=604800`                                                                                                                         |
| `robots.txt`, `sitemap.xml`, manifest | `public, max-age=3600, stale-while-revalidate=86400`                                                                                                                           |
| `llms.txt`                            | `public, max-age=86400`                                                                                                                                                        |
| `sw.js`                               | `no-cache` (browsers always check for a new service worker)                                                                                                                    |
| Cloudflare error pages `/errors/*`    | `public, max-age=300`                                                                                                                                                          |
| Every page and API                    | `private, no-store` + `Vary: Cookie` (set by `worker.ts` for anything that didn't choose a policy). Documents and exports `private, no-store`, media `private` with a max-age. |
| Where it's set                        | `public/_headers` (static files), `next.config.ts` (generated public files), `worker.ts` (everything else).                                                                    |
| SSL                                   | Cloudflare edge certificate, HSTS 2 years with preload. Dashboard: SSL "Full (strict)", minimum TLS 1.2, Always Use HTTPS (Prajwal to confirm).                                |

## 8. Operations

| Item                              |     | Notes                                                                                                                                                                        |
| --------------------------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI                                | ✅  | Typecheck, unit tests, Rust tests on every PR and push.                                                                                                                      |
| Smoke tests and uptime            | ✅  | `.github/workflows/smoke.yml` runs `scripts/smoke.mjs` against the live site after each deploy and every 6 hours. A failed run emails the owner.                             |
| Regression tests                  | ✅  | Playwright suites (flows, e2e, pay privacy, networks, expiry) plus `scripts/security/attack.cjs`, run on a local build before each PR.                                       |
| Multiple devices                  | ✅  | Every page × 4 roles × phone and desktop sweep: no errors, no sideways scroll.                                                                                               |
| Logs, error tracking, alerting    | ✅  | Workers observability logs every request and `console.error`. Smoke failures alert by email.                                                                                 |
| Spend caps                        | ✅  | Workers Free plan has hard limits (no surprise bills). Workers AI stays in the free daily allocation, and the assistant is rate limited to 20 requests a minute per address. |
| Backups and a tested restore      | ⏳  | 30 days per company (Durable Objects) and D1 Time Travel (7 days Free, 30 Paid), always on. `scripts/restore-drill.mjs` restores a chosen minute into a new copy and times it; `/__ops/restore` (off until OPS_KEY is set) for real incidents. Prajwal: run the drill once and note the times here. |
| Rollback plan                     | ✅  | `DEPLOY.md` → "When a deploy goes wrong": roll back in the dashboard or with `wrangler rollback`. Migrations only add.                                                       |
| Secrets out of the repo, rotation | ✅  | `wrangler secret put` only. Rotation steps in `DEPLOY.md`.                                                                                                                   |
| Staging                           | ⏳  | PR previews on Workers Builds fail at the moment, so local `wrangler dev` builds are the staging step.                                                                       |
| Email auth (SPF, DKIM, DMARC)     | ⏳  | Prajwal: in Resend, verify praxel.space (adds SPF and DKIM), then add `_dmarc.praxel.space` TXT `v=DMARC1; p=quarantine; rua=mailto:contact@praxel.space`.                   |
| Evals and prompt injection        | ✅  | The assistant only sees the asker's own data and treats sources as data. Fallback answers are tested.                                                                        |
| README                            | ✅  | `README.md` and `DEPLOY.md`.                                                                                                                                                 |

## 9. Market readiness

| Item                 |     | Notes                                                                                                                                                                                                                                                                                 |
| -------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pricing page         | ✅  | `/pricing`: Free, Growth, Enterprise, a live calculator (maths in the Rust core) and pricing FAQ. JSON-LD offers and llms.txt match.                                                                                                                                                  |
| Plans in the product | ✅  | 30-day Growth trial for new companies, grace until 28 Feb 2027 for existing ones, then Free for up to 10 active people. Over the limit nothing is locked; only adding people (new hire, import, hired candidate) waits. Admin banner near trial end. Unit tested (`billing.test.ts`). |
| Billing              | ⏳  | Settings → Plan & billing: upgrade on Razorpay's hosted page, invoices, cancel at period end; signed webhook; nightly seat sync. Prajwal: create the Razorpay account, plans and webhook, then add the secrets (DEPLOY.md → Billing).                                                 |
| Help centre          | ✅  | `/help` and `/help/[article]`, the same articles Pip answers from, with search.                                                                                                                                                                                                       |
| Feature pages        | ✅  | `/features` and one page per area with real screenshots from the demo company. Every claim checked against the product.                                                                                                                                                               |
| Changelog            | ✅  | `/changelog`, written for customers.                                                                                                                                                                                                                                                  |
| Status page          | ✅  | `/status`: live checks of the app, D1, company databases, email, assistant and payments, cached for a minute.                                                                                                                                                                         |
| Contact and support  | ✅  | `/support` form (honeypot, rate limit, Turnstile) emails contact@praxel.space with reply-to set to the sender. Falls back to a plain email address if sending isn't set up.                                                                                                           |
| Onboarding emails    | ✅  | Nightly, once each: day 1 invite your team (if under 3 people), day 7 try payroll (if none run), a week before the trial ends (if over 10 people). Only to admins with email on.                                                                                                      |
| No "(s)" plurals     | ✅  | Visible leave, approval and timesheet strings use proper singular and plural.                                                                                                                                                                                                         |

## Reliability group

| Item | Status | Note |
| --- | --- | --- |
| Point-in-time recovery | ⏳ | Built and documented (DEPLOY.md → Restoring data). Needs one real drill run with Cloudflare access. |
| Request time budget | ✅ | 10 s per request (30 s exports/payroll/imports, 40 s assistant), checked before every database query and passed to every outside call; cancelled when the person leaves (`src/lib/deadline.ts`, 7 tests, `scripts/checks/deadline.cjs`). |


## Speed and layout group

| Item | Status | Note |
| --- | --- | --- |
| 400% zoom (320 px) | ✅ | 21 pages incl. sign-in, time off, expenses, people, billing: nothing cut off, no sideways scroll (`scripts/checks/zoom.cjs`). |
| Container queries | ✅ | Stat and KPI cards size by their own width; checked at 160/250/400/800 px (`scripts/checks/cards.cjs`). |
| content-visibility | ✅ | Long sections below the first screen; `/` style+layout 260 → 195 ms at CPU ×4. Anchors, find-in-page, focus and scrollbar checked (`scripts/checks/content-visibility.cjs`). |
| Idle-time jobs | ✅ | Service worker and console notice wait for idle; no JavaScript task over 50 ms while scrolling the 5 busiest pages. An occasional 51–77 ms browser layout task on /people remains (`scripts/checks/long-tasks.cjs`). |

## Design playbook group

| Item | Status | Note |
| --- | --- | --- |
| Design memory | ✅ | `DESIGN.md` (tokens, type, components, motion, words); `CLAUDE.md` points to it; `scripts/checks/tokens.cjs` finds raw colours (none). |
| Phone popups as bottom sheets | ✅ | Full-width sheet, grab bar closes it, Save row sticks above the keyboard; centred dialog on wider screens (`scripts/checks/playbook.cjs`). |
| Pricing cards show only what's new | ✅ | "Everything in Free, plus", one Recommended plan, full comparison table. |
| Undo after delete | ✅ | Offices, holidays, leave types, teams, policies, letter templates, goals: deleted at once with Undo; server keeps rows 10 min; only the deleter can restore, once. |
