import { ExportButton } from "@/components/export-button";
import { Suspense } from "react";
import { getDb, schema } from "@/db/client";
import { requireUser, canManagePeople, hasCompAccess } from "@/lib/auth";
import { directory } from "@/lib/queries";
import { PageHeader } from "@/components/ui";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { AddEmployee, Directory } from "./client";

export const metadata = { title: "People" };

export default async function PeoplePage() {
  const user = await requireUser();
  const db = await getDb();
  const [people, departments, org, fmt, t] = await Promise.all([
    directory(),
    db.select().from(schema.departments).orderBy(schema.departments.name),
    getOrg(),
    getFmt(),
    getT(),
  ]);
  return (
    <>
      <PageHeader
        title={t("People")}
        description={t("{n} people across {teams} teams and {offices} offices at {company}.", {
          n: people.length,
          teams: departments.length,
          offices: org.offices.length,
          company: org.name,
        })}
        actions={
          canManagePeople(user) ? (
            <Suspense>
              <ExportButton href="/api/csv/people" label={t("Export CSV")} />
              <AddEmployee
                departments={departments}
                offices={org.offices.map((o) => ({ id: o.id, name: o.name, currency: o.currency, isHq: o.isHq }))}
                managers={people.filter((p) => ["admin", "hr", "manager"].includes(p.role)).map((p) => ({ id: p.id, name: p.name }))}
                today={fmt.today()}
                canSetPay={hasCompAccess(user)}
                admin={user.role === "admin"}
              />
            </Suspense>
          ) : null
        }
      />
      <Directory
        people={people}
        departments={departments.map((d) => ({ id: d.id, name: d.name, hue: d.hue }))}
        offices={org.offices.map((o) => ({ id: o.id, name: o.city, country: o.country }))}
      />
    </>
  );
}
