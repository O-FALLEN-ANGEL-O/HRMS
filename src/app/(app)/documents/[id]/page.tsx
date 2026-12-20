import Link from "@/components/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Download, ShieldCheck } from "lucide-react";
import { getDb, schema } from "@/db/client";
import { requireUser, isPeopleTeam } from "@/lib/auth";
import { payAccess } from "@/lib/pay-access";
import { getFmt } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { Avatar, Button, Panel, Pill, StatusPill } from "@/components/ui";
import { sha256Hex } from "@/lib/password";
import { AcknowledgeButton, DeleteDocument, ExpiryEditor, PrintButton, RequestSignature, SignaturePad, SignatureView } from "../client";
import { expiryState } from "@/lib/doc-expiry";

export const metadata = { title: "Document" };

const signer = alias(schema.employees, "signer");

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const db = await getDb();
  const [t, fmt] = await Promise.all([getT(), getFmt()]);
  const doc = await db.query.documents.findFirst({ where: eq(schema.documents.id, id) });
  if (!doc) notFound();
  const hr = isPeopleTeam(user);

  const [requests, owner, ack, ackCount, people, uploader] = await Promise.all([
    db
      .select({ r: schema.signatureRequests, name: signer.name, hue: signer.hue })
      .from(schema.signatureRequests)
      .innerJoin(signer, eq(schema.signatureRequests.signerId, signer.id))
      .where(eq(schema.signatureRequests.documentId, id))
      .orderBy(desc(schema.signatureRequests.createdAt)),
    doc.employeeId ? db.query.employees.findFirst({ where: eq(schema.employees.id, doc.employeeId) }) : null,
    db.query.acknowledgements.findFirst({ where: and(eq(schema.acknowledgements.documentId, id), eq(schema.acknowledgements.employeeId, user.id)) }),
    doc.requiresAck ? db.$count(schema.acknowledgements, eq(schema.acknowledgements.documentId, id)) : 0,
    hr ? db.select({ id: schema.employees.id, name: schema.employees.name }).from(schema.employees).orderBy(schema.employees.name) : [],
    db.query.employees.findFirst({ where: eq(schema.employees.id, doc.uploadedBy) }),
  ]);
  const signerIds = requests.map((r) => r.r.signerId);
  const allowed =
    hr ||
    doc.employeeId === user.id ||
    signerIds.includes(user.id) ||
    (!doc.employeeId && doc.audience === "everyone") ||
    (owner?.managerId === user.id && !!doc.employeeId);
  // Letters with salary in them follow the pay rule, not the document rule.
  const payOk = !doc.containsPay || !doc.employeeId || doc.employeeId === user.id || (await payAccess(user)).canSee(doc.employeeId);
  if (!allowed || !payOk) notFound();

  const myRequest = requests.find((r) => r.r.signerId === user.id && r.r.status === "pending");
  // Re-hash text documents now, to show whether the content still matches what was signed.
  const currentHash = doc.body !== null ? await sha256Hex(doc.body) : doc.sha256;
  const intact = currentHash === doc.sha256;
  const canDelete = hr || (doc.uploadedBy === user.id && doc.employeeId === user.id);
  const isImage = doc.mime?.startsWith("image/");
  const isPdf = doc.mime === "application/pdf";

  const expiry = expiryState(doc.expiresOn, fmt.today());

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <nav className="no-print text-ink-3 text-sm">
        <Link href="/documents" className="hover:text-ink">
          {t("Documents")}
        </Link>{" "}
        / {doc.title}
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl">{doc.title}</h1>
          <p className="text-ink-2 mt-1 text-sm">
            {t(doc.kind[0]!.toUpperCase() + doc.kind.slice(1))}
            {owner ? ` · ${t("for {name}", { name: owner.name })}` : ""} ·{" "}
            {t("added {date} by {name}", { date: fmt.date(doc.createdAt, { day: "numeric", month: "long", year: "numeric" }), name: uploader?.name ?? "—" })}
          </p>
          {expiry ? (
            <Pill t={expiry.tone} className="mt-2">
              {expiry.days < 0
                ? t("Expired {date}", { date: fmt.date(doc.expiresOn!, { day: "numeric", month: "long", year: "numeric" }) })
                : expiry.days === 0
                  ? t("Expires today")
                  : t("Valid until {date} · {n} days left", {
                      date: fmt.date(doc.expiresOn!, { day: "numeric", month: "long", year: "numeric" }),
                      n: expiry.days,
                    })}
            </Pill>
          ) : null}
        </div>
        <div className="no-print flex flex-wrap gap-2">
          {doc.body === null ? (
            <Button asChild variant="outline">
              <a href={`/api/documents/${doc.id}`}>
                <Download aria-hidden /> {t("Download")}
              </a>
            </Button>
          ) : (
            <PrintButton />
          )}
          {hr ? <RequestSignature documentId={doc.id} people={people} /> : null}
          {canDelete ? <DeleteDocument id={doc.id} /> : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <article className="panel overflow-hidden print:border-0">
          {doc.body !== null ? (
            <div className="px-7 py-8 text-[0.95rem] leading-relaxed whitespace-pre-wrap">{doc.body}</div>
          ) : isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/documents/${doc.id}?inline=1`} alt={doc.title} className="w-full" />
          ) : isPdf ? (
            <iframe src={`/api/documents/${doc.id}?inline=1`} title={doc.title} className="h-[75vh] w-full" />
          ) : (
            <div className="text-ink-2 px-7 py-10 text-sm">
              {t("{file} ({size} KB). Download it to open.", { file: doc.fileName ?? "file", size: Math.max(1, Math.round(doc.size / 1024)) })}
            </div>
          )}
          {requests.filter((r) => r.r.status === "signed").length ? (
            <div className="border-line grid gap-6 border-t px-7 py-6 sm:grid-cols-2">
              {requests
                .filter((r) => r.r.status === "signed")
                .map((r) => (
                  <div key={r.r.id}>
                    <SignatureView path={r.r.signature ?? ""} />
                    <p className="border-ink/40 mt-1 border-t pt-1 text-sm font-medium">{r.r.signedName}</p>
                    <p className="text-ink-3 text-xs">{t("Signed {date}", { date: fmt.dateTime(r.r.signedAt) })}</p>
                  </div>
                ))}
            </div>
          ) : null}
        </article>

        <div className="no-print space-y-6">
          {doc.employeeId && (hr || doc.employeeId === user.id) && doc.body === null ? (
            <Panel title={t("Validity")}>
              <ExpiryEditor id={doc.id} value={doc.expiresOn} />
            </Panel>
          ) : null}
          {myRequest ? (
            <Panel title={t("Sign this document")}>
              {myRequest.r.message ? <p className="bg-surface-2 mb-4 rounded-lg px-3 py-2 text-sm">{myRequest.r.message}</p> : null}
              <SignaturePad requestId={myRequest.r.id} name={user.name} />
            </Panel>
          ) : null}

          {doc.requiresAck ? (
            <Panel title={t("Acknowledgement")}>
              {ack ? (
                <p className="text-teal flex items-center gap-2 text-sm">
                  <ShieldCheck className="size-4" aria-hidden />{" "}
                  {t("You acknowledged this on {date}.", { date: fmt.date(ack.at, { day: "numeric", month: "long", year: "numeric" }) })}
                </p>
              ) : (
                <AcknowledgeButton id={doc.id} />
              )}
              {hr ? <p className="text-ink-3 mt-3 text-xs">{t("{n} people have acknowledged this so far.", { n: ackCount })}</p> : null}
            </Panel>
          ) : null}

          <Panel title={t("Signing record")}>
            <dl className="space-y-2 text-xs">
              <div>
                <dt className="text-ink-3">{t("Document fingerprint (SHA-256)")}</dt>
                <dd className="tabular font-mono break-all">{doc.sha256}</dd>
              </div>
              <div className="flex items-center gap-2">
                {intact ? <Pill t="good">{t("Unchanged since it was created")}</Pill> : <Pill t="bad">{t("Content changed after it was created")}</Pill>}
              </div>
            </dl>
            {requests.length ? (
              <ul className="divide-line mt-4 divide-y text-sm">
                {requests.map((r) => (
                  <li key={r.r.id} className="py-2.5">
                    <div className="flex items-center gap-2">
                      <Avatar name={r.name} hue={r.hue} size={24} />
                      <span className="flex-1 font-medium">{r.name}</span>
                      <StatusPill status={r.r.status} />
                    </div>
                    <dl className="text-ink-3 ms-8 mt-1.5 space-y-0.5 text-xs">
                      <div>{t("Requested {date}", { date: fmt.dateTime(r.r.createdAt) })}</div>
                      {r.r.signedAt ? (
                        <div>
                          {r.r.status === "signed"
                            ? t("Signed {date}", { date: fmt.dateTime(r.r.signedAt) })
                            : t("Declined {date}", { date: fmt.dateTime(r.r.signedAt) })}
                        </div>
                      ) : null}
                      {r.r.declineReason ? <div>“{r.r.declineReason}”</div> : null}
                      {r.r.ip ? <div>{t("From {ip}", { ip: r.r.ip })}</div> : null}
                      {r.r.userAgent ? <div className="break-all">{r.r.userAgent}</div> : null}
                      {r.r.documentHash ? (
                        <div className={r.r.documentHash === doc.sha256 ? "text-teal" : "text-rose"}>
                          {r.r.documentHash === doc.sha256 ? t("Signed this exact version") : t("Signed a different version")}
                        </div>
                      ) : null}
                    </dl>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-2 mt-4 text-sm">{t("No signatures requested.")}</p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
