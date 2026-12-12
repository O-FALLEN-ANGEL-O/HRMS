import { desc, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { requireUser } from "@/lib/auth";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { emailConfigured } from "@/lib/email";
import { approvalRules, stepsFor } from "@/lib/approvals";
import { Panel, Pill } from "@/components/ui";
import { ApiKeys, ApprovalRulesForm, Webhooks } from "./client";

export const metadata = { title: "Integrations" };

export default async function IntegrationsPage() {
  const user = await requireUser();
  const db = await getDb();
  const [t, fmt, org, rules, configured, outbox, hooks, keys] = await Promise.all([
    getT(),
    getFmt(),
    getOrg(),
    approvalRules(),
    emailConfigured(),
    db.select().from(schema.emailOutbox).orderBy(desc(schema.emailOutbox.createdAt)).limit(25),
    db.select().from(schema.webhooks).orderBy(desc(schema.webhooks.createdAt)),
    db.select().from(schema.apiKeys).where(isNull(schema.apiKeys.revokedAt)).orderBy(desc(schema.apiKeys.createdAt)),
  ]);
  const admin = user.role === "admin";
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Panel title={t("Approval workflows")}>
        <ApprovalRulesForm flows={{ leave: stepsFor("leave", rules), expense: stepsFor("expense", rules) }} currency={org.currency} />
      </Panel>
      <Panel title={t("Email")}>
        <p className="text-sm">
          {configured ? <Pill t="good">{t("Sending")}</Pill> : <Pill t="warn">{t("Not connected")}</Pill>}{" "}
          <span className="text-ink-2">
            {configured
              ? t("Invites, password resets and alerts are emailed to people.")
              : t("Emails are kept below but not delivered. Your administrator adds RESEND_API_KEY and EMAIL_FROM to the Worker's secrets to start sending.")}
          </span>
        </p>
        <ul className="divide-line mt-4 max-h-80 divide-y overflow-y-auto text-sm">
          {outbox.length ? (
            outbox.map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{e.subject}</span>
                  <span className="text-ink-3 block truncate text-xs">
                    {e.to} · {fmt.timeAgo(e.createdAt)}
                    {e.error ? ` · ${e.error}` : ""}
                  </span>
                </span>
                <Pill t={e.status === "sent" ? "good" : e.status === "failed" ? "bad" : "neutral"}>{t(e.status)}</Pill>
              </li>
            ))
          ) : (
            <li className="text-ink-2 py-2">{t("No emails yet.")}</li>
          )}
        </ul>
      </Panel>
      <Panel title={t("Slack, Teams and webhooks")}>
        <Webhooks
          admin={admin}
          hooks={hooks.map((h) => ({
            id: h.id,
            kind: h.kind,
            url: h.url.replace(/(https:\/\/[^/]+\/).{6,}/, "$1…"),
            lastStatus: h.lastStatus,
            secret: h.kind === "generic" ? h.secret : null,
          }))}
        />
      </Panel>
      <Panel title={t("API")}>
        <ApiKeys
          admin={admin}
          keys={keys.map((k) => ({
            id: k.id,
            name: k.name,
            prefix: k.prefix,
            lastUsed: k.lastUsedAt ? fmt.timeAgo(k.lastUsedAt) : null,
            created: fmt.date(k.createdAt),
          }))}
        />
      </Panel>
    </div>
  );
}
