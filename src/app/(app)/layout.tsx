import { and, eq } from "drizzle-orm";
import { feedBadge, publishDue } from "@/lib/feed";
import { applyDuePayChanges } from "@/lib/pay-apply";
import { todayIn } from "@/lib/utils";
import { requireUser } from "@/lib/auth";
import { approvalsCount, directory, unreadNotifications } from "@/lib/queries";
import { navFor } from "@/lib/nav";
import { getFmtConfig, getOrg } from "@/lib/org";
import { getDb, schema } from "@/db/client";
import { getDict, getLang } from "@/lib/i18n/server";
import { LocaleProvider } from "@/lib/i18n/client";
import { AppShell } from "@/components/app-shell";
import { MotionProvider } from "@/components/motion-provider";
import { Toaster } from "sonner";
import { AssistantWidget } from "@/components/assistant/widget";
import { OfflineBanner } from "@/components/offline-banner";
import { ScreenGuard } from "@/components/screen-guard";
import { LiveSync } from "@/components/live-sync";
import { VerifyBanner } from "@/components/verify-banner";
import { PlanBanner } from "@/components/plan-banner";
import { personaFor } from "@/lib/assistant/intents";

export const dynamic = "force-dynamic";

// Signed-in pages are private: keep them out of search engines.
export const metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const db = await getDb();
  await Promise.all([publishDue().catch(() => 0), applyDuePayChanges(todayIn((await getOrg()).timezone)).catch(() => 0)]);
  const [org, approvals, notifications, people, toSign, fmt, lang, dict, feed] = await Promise.all([
    getOrg(),
    approvalsCount(user),
    unreadNotifications(user.id),
    directory(),
    db.$count(schema.signatureRequests, and(eq(schema.signatureRequests.signerId, user.id), eq(schema.signatureRequests.status, "pending"))),
    getFmtConfig(),
    getLang(),
    getDict(),
    feedBadge(user),
  ]);
  return (
    <LocaleProvider lang={lang} dict={dict} fmt={fmt}>
      <MotionProvider>
        <LiveSync
          latest={
            notifications[0] && !notifications[0].readAt
              ? { id: notifications[0].id, title: notifications[0].title, vars: notifications[0].vars, href: notifications[0].href }
              : null
          }
        >
          <AppShell
            persona={personaFor(user.role, user.reportCount)}
            user={{ id: user.id, name: user.name, title: user.title, role: user.role, hue: user.hue, isDemo: org.isDemo }}
            nav={navFor({ role: user.role, reportCount: user.reportCount, flags: org.flags, setupDone: org.setupDone }).map(({ show, ...rest }) => rest)}
            approvals={approvals}
            documents={toSign}
            feed={feed.unread}
            orgName={org.name}
            notifications={notifications.map((n) => ({ id: n.id, title: n.title, vars: n.vars, href: n.href, read: !!n.readAt, createdAt: n.createdAt }))}
            people={people.map((p) => ({ id: p.id, name: p.name, title: p.title }))}
          >
            {!user.emailVerifiedAt && user.role === "admin" && !org.isDemo ? <VerifyBanner email={user.email} /> : null}
            {user.role === "admin" && !org.isDemo ? <PlanBanner orgId={user.orgId} today={todayIn(org.timezone)} /> : null}
            {children}
          </AppShell>
        </LiveSync>
        <OfflineBanner />
        <ScreenGuard />
        <AssistantWidget userId={user.id} firstName={user.name.split(" ")[0]!} persona={personaFor(user.role, user.reportCount)} />
        <Toaster
          position="bottom-right"
          mobileOffset={{ bottom: "calc(5.5rem + env(safe-area-inset-bottom))" }}
          dir={lang === "ar" ? "rtl" : "ltr"}
          toastOptions={{ className: "!rounded-[10px] !border-line !bg-surface !text-ink !font-sans" }}
        />
      </MotionProvider>
    </LocaleProvider>
  );
}
