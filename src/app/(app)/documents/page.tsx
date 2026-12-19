import Link from "@/components/link";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { FileSignature, FileText, ShieldCheck } from "lucide-react";
import { getDb, schema } from "@/db/client";
import { requireUser, isPeopleTeam } from "@/lib/auth";
import { getFmt } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { Avatar, EmptyState, PageHeader, Panel, Pill, StatusPill } from "@/components/ui";
import { DOCUMENT_KINDS } from "@/db/schema";
import { NewFromTemplate, TemplateEditor, UploadDocument } from "./client";

export const metadata = { title: "Documents" };

const signer = alias(schema.employees, "signer");
const owner = alias(schema.employees, "owner");

export default async function DocumentsPage() {
  const user = await requireUser();
  const db = await getDb();
  const [t, fmt] = await Promise.all([getT(), getFmt()]);
  const hr = isPeopleTeam(user);

  const [toSign, toAck, mine, company, templates, people, requests, ackStats, headcount] = await Promise.all([
    db
      .select({ r: schema.signatureRequests, title: schema.documents.title })
      .from(schema.signatureRequests)
      .innerJoin(schema.documents, eq(schema.signatureRequests.documentId, schema.documents.id))
      .where(and(eq(schema.signatureRequests.signerId, user.id), eq(schema.signatureRequests.status, "pending"))),
    db
      .select({ id: schema.documents.id, title: schema.documents.title, createdAt: schema.documents.createdAt })
      .from(schema.documents)
      .leftJoin(schema.acknowledgements, and(eq(schema.acknowledgements.documentId, schema.documents.id), eq(schema.acknowledgements.employeeId, user.id)))
      .where(and(eq(schema.documents.requiresAck, true), isNull(schema.acknowledgements.employeeId))),
    db.select().from(schema.documents).where(eq(schema.documents.employeeId, user.id)).orderBy(desc(schema.documents.createdAt)),
    db
      .select()
      .from(schema.documents)
      .where(and(isNull(schema.documents.employeeId), hr ? undefined : eq(schema.documents.audience, "everyone")))
      .orderBy(desc(schema.documents.createdAt)),
    hr ? db.select().from(schema.documentTemplates).orderBy(schema.documentTemplates.name) : [],
    hr
      ? db
          .select({ id: schema.employees.id, name: schema.employees.name })
          .from(schema.employees)
          .where(sql`${schema.employees.status} != 'exited'`)
          .orderBy(schema.employees.name)
      : [],
    hr
      ? db
          .select({ r: schema.signatureRequests, title: schema.documents.title, name: signer.name, hue: signer.hue, docId: schema.documents.id })
          .from(schema.signatureRequests)
          .innerJoin(schema.documents, eq(schema.signatureRequests.documentId, schema.documents.id))
          .innerJoin(signer, eq(schema.signatureRequests.signerId, signer.id))
          .orderBy(desc(schema.signatureRequests.createdAt))
          .limit(25)
      : [],
    db
      .select({ documentId: schema.acknowledgements.documentId, n: sql<number>`count(*)` })
      .from(schema.acknowledgements)
      .groupBy(schema.acknowledgements.documentId),
    db.$count(schema.employees, eq(schema.employees.status, "active")),
  ]);
  // People-team view of everyone's personal files.
  const personal = hr
    ? await db
        .select({ d: schema.documents, name: owner.name })
        .from(schema.documents)
        .innerJoin(owner, eq(schema.documents.employeeId, owner.id))
        .where(
          or(
            eq(schema.documents.kind, "contract"),
            eq(schema.documents.kind, "offer"),
            eq(schema.documents.kind, "identity"),
            eq(schema.documents.kind, "payroll"),
          ),
        )
        .orderBy(desc(schema.documents.createdAt))
        .limit(30)
    : [];
  const kinds = DOCUMENT_KINDS.map((k) => ({ value: k, label: t(k[0]!.toUpperCase() + k.slice(1)) }));

  return (
    <>
      <PageHeader
        title={t("Documents")}
        description={
          hr
            ? t("Contracts, offer letters and policies. Send them for e-signature and see who has signed or read them.")
            : t("Your contracts and letters, and company policies to read.")
        }
        actions={
          <>
            <UploadDocument kinds={kinds} people={hr ? people : []} hr={hr} />
            {hr && templates.length ? <NewFromTemplate templates={templates.map((x) => ({ id: x.id, name: x.name }))} people={people} /> : null}
          </>
        }
      />

      {toSign.length || toAck.length ? (
        <section className="mb-6 space-y-2" aria-label={t("Waiting for you")}>
          {toSign.map((s) => (
            <Link key={s.r.id} href={`/documents/${s.r.documentId}`} className="panel border-marigold/60 hover:border-marigold flex items-center gap-3 p-4">
              <FileSignature className="text-marigold-ink size-5" aria-hidden />
              <span className="flex-1">
                <span className="font-medium">{t("Sign: {title}", { title: s.title })}</span>
                {s.r.message ? <span className="text-ink-2 block text-sm">{s.r.message}</span> : null}
              </span>
              <Pill t="warn">{t("Needs your signature")}</Pill>
            </Link>
          ))}
          {toAck.map((d) => (
            <Link key={d.id} href={`/documents/${d.id}`} className="panel hover:border-line-strong flex items-center gap-3 p-4">
              <ShieldCheck className="text-sky size-5" aria-hidden />
              <span className="flex-1 font-medium">{t("Read and acknowledge: {title}", { title: d.title })}</span>
              <Pill t="info">{t("To read")}</Pill>
            </Link>
          ))}
        </section>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title={t("Your documents")} bodyClassName="p-0">
          {mine.length ? (
            <DocList rows={mine.map((d) => ({ id: d.id, title: d.title, kind: d.kind, date: fmt.date(d.createdAt), file: d.fileName }))} t={t} />
          ) : (
            <EmptyState icon={<FileText />} title={t("Nothing here yet")}>
              {t("Offer letters, contracts and anything HR shares with you will appear here. You can also upload your own documents.")}
            </EmptyState>
          )}
        </Panel>
        <Panel title={t("Company documents")} bodyClassName="p-0">
          {company.length ? (
            <ul className="divide-line divide-y">
              {company.map((d) => {
                const n = Number(ackStats.find((a) => a.documentId === d.id)?.n ?? 0);
                return (
                  <li key={d.id}>
                    <Link href={`/documents/${d.id}`} className="hover:bg-surface-2 flex items-center gap-3 px-5 py-3">
                      <FileText className="text-ink-3 size-4" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{d.title}</span>
                        <span className="text-ink-3 text-xs">
                          {t(d.kind[0]!.toUpperCase() + d.kind.slice(1))} · {fmt.date(d.createdAt)}
                          {d.audience === "people_team" ? ` · ${t("People team only")}` : ""}
                        </span>
                      </span>
                      {d.requiresAck ? (
                        hr ? (
                          <span className="text-ink-2 tabular text-xs">{t("{n} of {total} read", { n, total: headcount })}</span>
                        ) : (
                          <Pill t="info">{t("Acknowledge")}</Pill>
                        )
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-ink-2 px-5 py-5 text-sm">{t("No company documents yet.")}</p>
          )}
        </Panel>
      </div>

      {hr ? (
        <div className="mt-6 grid gap-6 xl:grid-cols-2">
          <Panel title={t("Signatures")} bodyClassName="p-0">
            {requests.length ? (
              <ul className="divide-line divide-y">
                {requests.map((r) => (
                  <li key={r.r.id}>
                    <Link href={`/documents/${r.docId}`} className="hover:bg-surface-2 flex items-center gap-3 px-5 py-2.5 text-sm">
                      <Avatar name={r.name} hue={r.hue} size={26} />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{r.name}</span> <span className="text-ink-2">{r.title}</span>
                      </span>
                      <StatusPill status={r.r.status} />
                      <span className="text-ink-3 text-xs">{fmt.date(r.r.signedAt ?? r.r.createdAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-2 px-5 py-5 text-sm">{t("Signature requests you send show up here.")}</p>
            )}
          </Panel>
          <Panel title={t("Templates")} bodyClassName="p-0" action={<TemplateEditor kinds={kinds} people={people} />}>
            <ul className="divide-line divide-y">
              {templates.map((x) => (
                <li key={x.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                  <FileText className="text-ink-3 size-4" aria-hidden />
                  <span className="flex-1 font-medium">{t(x.name)}</span>
                  <TemplateEditor kinds={kinds} people={people} template={{ id: x.id, name: x.name, kind: x.kind, body: x.body }} />
                </li>
              ))}
            </ul>
            <p className="text-ink-3 border-line border-t px-5 py-3 text-xs">
              {t("Merge fields:")}{" "}
              {
                "{{employee.name}} {{employee.title}} {{employee.joinedOn}} {{office.name}} {{office.country}} {{manager.name}} {{salary.annual}} {{company.name}} {{today}} {{custom.anything}}"
              }
            </p>
          </Panel>
          {personal.length ? (
            <Panel title={t("People's documents")} className="xl:col-span-2" bodyClassName="p-0">
              <DocList
                rows={personal.map((p) => ({ id: p.d.id, title: p.d.title, kind: p.d.kind, date: fmt.date(p.d.createdAt), file: p.d.fileName, who: p.name }))}
                t={t}
              />
            </Panel>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function DocList({
  rows,
  t,
}: {
  rows: { id: string; title: string; kind: string; date: string; file: string | null; who?: string }[];
  t: (s: string) => string;
}) {
  return (
    <ul className="divide-line divide-y">
      {rows.map((d) => (
        <li key={d.id}>
          <Link href={`/documents/${d.id}`} className="hover:bg-surface-2 flex items-center gap-3 px-5 py-3">
            <FileText className="text-ink-3 size-4" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{d.title}</span>
              <span className="text-ink-3 text-xs">
                {d.who ? `${d.who} · ` : ""}
                {t(d.kind[0]!.toUpperCase() + d.kind.slice(1))} · {d.date}
                {d.file ? ` · ${d.file}` : ""}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
