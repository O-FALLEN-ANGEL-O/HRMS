import { requireRole, isPeopleTeam } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { SettingsTabs } from "./tabs";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole(isPeopleTeam);
  const t = await getT();
  const tabs = [
    ...(user.role === "admin"
      ? [
          { href: "/settings", label: t("Company") },
          { href: "/settings/offices", label: t("Offices") },
          { href: "/settings/billing", label: t("Plan & billing") },
        ]
      : []),
    { href: "/settings/time-off", label: t("Leave & holidays") },
    { href: "/settings/payroll", label: t("Payroll rules") },
    { href: "/settings/teams", label: t("Teams") },
    { href: "/settings/policies", label: t("Policies") },
    { href: "/settings/integrations", label: t("Approvals & integrations") },
    { href: "/settings/assistant", label: t("Assistant") },
    { href: "/settings/activity", label: t("Activity") },
  ];
  return (
    <>
      <PageHeader title={t("Settings")} description={t("How your company works in HR+: offices, countries, leave, payroll and policies.")} />
      <SettingsTabs tabs={tabs} />
      <div className="mt-6">{children}</div>
    </>
  );
}
