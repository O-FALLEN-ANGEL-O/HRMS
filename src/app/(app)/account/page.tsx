import { and, desc, eq, ne } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { isPeopleTeam, requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { PageHeader, Panel } from "@/components/ui";
import { safeJson } from "@/lib/utils";
import { AlertsToggle, CalendarFeed, DelegateForm, DetailsForm, InstallApp, PushToggle, TwoStep } from "./client";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUser();
  const db = await getDb();
  const [t, me, pending, people] = await Promise.all([
    getT(),
    db.query.employees.findFirst({ where: eq(schema.employees.id, user.id) }),
    db.query.profileChanges.findFirst({
      where: and(eq(schema.profileChanges.employeeId, user.id), eq(schema.profileChanges.status, "pending")),
      orderBy: desc(schema.profileChanges.createdAt),
    }),
    user.reportCount > 0 || isPeopleTeam(user)
      ? db
          .select({ id: schema.employees.id, name: schema.employees.name, title: schema.employees.title })
          .from(schema.employees)
          .where(and(ne(schema.employees.status, "exited"), ne(schema.employees.id, user.id)))
          .orderBy(schema.employees.name)
      : [],
  ]);
  const ids = safeJson<Record<string, string>>(me!.statutoryIds, {});
  const country = user.office?.country ?? "IN";
  return (
    <>
      <PageHeader title={t("My account")} description={t("Your contact and bank details, sign-in security, alerts and calendar.")} />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Panel title={t("My details")}>
          <DetailsForm
            country={country}
            pending={!!pending}
            values={{
              phone: me!.phone ?? "",
              personalEmail: me!.personalEmail ?? "",
              address: me!.address ?? "",
              emergencyName: me!.emergencyName ?? "",
              emergencyPhone: me!.emergencyPhone ?? "",
              bankName: me!.bankName ?? "",
              bankAccount: me!.bankAccount ?? "",
              bankCode: me!.bankCode ?? "",
              uan: ids.uan ?? "",
              pan: ids.pan ?? "",
              taxId: ids.taxId ?? "",
            }}
          />
        </Panel>
        <div className="space-y-6">
          <Panel title={t("Two-step sign-in")}>
            <TwoStep enabled={me!.totpEnabled} />
          </Panel>
          <Panel title={t("Alerts")}>
            <div className="space-y-5">
              <PushToggle />
              <AlertsToggle on={me!.emailAlerts} email={me!.email} />
            </div>
          </Panel>
          <Panel title={t("Calendar")}>
            <CalendarFeed hasToken={!!me!.calendarToken} />
          </Panel>
          {people.length ? (
            <Panel title={t("While you're away")}>
              <DelegateForm
                people={people}
                current={
                  me!.delegateId && (me!.delegateUntil ?? "") >= new Date().toISOString().slice(0, 10)
                    ? { id: me!.delegateId, until: me!.delegateUntil! }
                    : null
                }
              />
            </Panel>
          ) : null}
          <Panel title={t("On your phone")}>
            <InstallApp />
          </Panel>
        </div>
      </div>
    </>
  );
}
