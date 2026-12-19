import { desc, eq } from "drizzle-orm";
import { ScrollText } from "lucide-react";
import Link from "@/components/link";
import { getDb, schema } from "@/db/client";
import { LETTER_KINDS } from "@/db/schema";
import { isPeopleTeam, requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { LETTER_INFO } from "@/lib/letters";
import { getFmt } from "@/lib/org";
import { payAccess } from "@/lib/pay-access";
import { Avatar, EmptyState, PageHeader, Panel, StatusPill } from "@/components/ui";
import { CancelLetter, DecideLetter, RequestLetter } from "./client";

export const metadata = { title: "Letters" };

export default async function LettersPage() {
  const user = await requireUser();
  const [db, t, fmt] = await Promise.all([getDb(), getT(), getFmt()]);
  const hr = isPeopleTeam(user);
  const [mine, queue, access] = await Promise.all([
    db.select().from(schema.letterRequests).where(eq(schema.letterRequests.employeeId, user.id)).orderBy(desc(schema.letterRequests.createdAt)).limit(30),
    hr
      ? db
          .select({ r: schema.letterRequests, name: schema.employees.name, hue: schema.employees.hue, title: schema.employees.title })
          .from(schema.letterRequests)
          .innerJoin(schema.employees, eq(schema.letterRequests.employeeId, schema.employees.id))
          .where(eq(schema.letterRequests.status, "pending"))
          .orderBy(schema.letterRequests.createdAt)
      : [],
    payAccess(user),
  ]);
  const kinds = LETTER_KINDS.map((k) => ({ id: k, label: LETTER_INFO[k].label, blurb: LETTER_INFO[k].blurb, instant: LETTER_INFO[k].instant }));
  const pending = queue.filter((q) => q.r.employeeId !== user.id && (!LETTER_INFO[q.r.kind].pay || access.canEdit(q.r.employeeId)));
  return (
    <>
      <PageHeader
        title={t("Letters")}
        description={t("Employment and address letters are ready instantly. Salary, visa, NOC and experience letters are checked and issued by HR.")}
        actions={<RequestLetter kinds={kinds} />}
      />
      <div className="grid gap-6 xl:grid-cols-2">
        {hr ? (
          <Panel title={t("Waiting for HR")} bodyClassName="p-0">
            {pending.length ? (
              <ul className="divide-line divide-y">
                {pending.map((q) => (
                  <li key={q.r.id} className="space-y-2 px-5 py-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={q.name} hue={q.hue} size={32} />
                      <div className="min-w-0">
                        <p className="font-medium">
                          {q.name} · <span className="font-normal">{t(LETTER_INFO[q.r.kind].label)}</span>
                        </p>
                        <p className="text-ink-3 text-xs">
                          {q.title} · {fmt.timeAgo(q.r.createdAt)}
                        </p>
                      </div>
                    </div>
                    <p className="text-ink-2 text-sm">
                      {q.r.purpose}
                      {q.r.addressedTo ? ` · ${t("to {who}", { who: q.r.addressedTo })}` : ""}
                    </p>
                    <DecideLetter id={q.r.id} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-2 px-5 py-5 text-sm">{t("No letters waiting.")}</p>
            )}
          </Panel>
        ) : null}
        <Panel title={t("Your letters")} bodyClassName="p-0">
          {mine.length ? (
            <ul className="divide-line divide-y">
              {mine.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="font-medium">{t(LETTER_INFO[r.kind].label)}</p>
                    <p className="text-ink-3 text-xs">
                      {r.purpose} · {fmt.date(r.createdAt.slice(0, 10))}
                      {r.note ? ` · “${r.note}”` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusPill status={r.status === "issued" ? "approved" : r.status} />
                    {r.documentId ? (
                      <Link href={`/documents/${r.documentId}`} className="text-sm font-medium underline">
                        {t("Open")}
                      </Link>
                    ) : r.status === "pending" ? (
                      <CancelLetter id={r.id} />
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<ScrollText />} title={t("No letters yet")}>
              {t("Need proof of employment for a bank, landlord or embassy? Ask for a letter and it's ready in seconds.")}
            </EmptyState>
          )}
        </Panel>
      </div>
    </>
  );
}
