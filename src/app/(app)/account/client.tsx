"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import qrcode from "qrcode-generator";
import { Bell, BellOff, BellRing, CalendarDays, Copy, Download, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import {
  calendarLink,
  confirmTotp,
  disableTotp,
  pushPublicKey,
  removePushSubscription,
  saveMyDetails,
  savePushSubscription,
  setDelegate,
  setEmailAlerts,
  startTotp,
} from "@/app/actions/account";
import { Button, Field, SubmitButton } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

type Result = { ok: boolean; message?: string; error?: string } | null;
const useToastResult = (state: Result) => {
  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success(state.message);
    else toast.error(state.error);
  }, [state]);
};

/* ---------------- Details ---------------- */

const BANK_CODE: Record<string, string> = { IN: "IFSC", GB: "Sort code", US: "Routing number", AE: "IBAN / SWIFT", SG: "Bank code" };

export function DetailsForm({ values, country, pending }: { values: Record<string, string>; country: string; pending: boolean }) {
  const t = useT();
  const [state, action] = useActionState(saveMyDetails, null);
  useToastResult(state);
  const input = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={label} htmlFor={`d-${name}`}>
      <input id={`d-${name}`} name={name} className="field" defaultValue={values[name]} {...props} />
    </Field>
  );
  return (
    <form action={action} className="space-y-5">
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="text-ink-3 mb-2 text-xs font-medium tracking-wide uppercase">{t("Contact")}</legend>
        {input("phone", t("Phone"), { type: "tel", autoComplete: "tel" })}
        {input("personalEmail", t("Personal email"), { type: "email", autoComplete: "email" })}
        <div className="sm:col-span-2">{input("address", t("Home address"), { autoComplete: "street-address" })}</div>
        {input("emergencyName", t("Emergency contact"), { autoComplete: "off" })}
        {input("emergencyPhone", t("Their phone"), { type: "tel", autoComplete: "off" })}
      </fieldset>
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="text-ink-3 mb-1 text-xs font-medium tracking-wide uppercase">{t("Bank and tax")}</legend>
        <p className="text-ink-2 -mt-1 text-xs sm:col-span-2">
          {pending ? t("A change is waiting for the People team's approval.") : t("Changes here are checked by the People team before your next pay.")}
        </p>
        {input("bankName", t("Bank"), { autoComplete: "off" })}
        {input("bankAccount", t("Account number"), { autoComplete: "off", inputMode: "numeric" })}
        {input("bankCode", t(BANK_CODE[country] ?? "Bank code"), { autoComplete: "off" })}
        {country === "IN" ? (
          <>
            {input("uan", t("UAN (provident fund)"), { autoComplete: "off" })}
            {input("pan", t("PAN"), { autoComplete: "off" })}
          </>
        ) : (
          input("taxId", t(country === "GB" ? "National Insurance number" : country === "US" ? "SSN (last 4)" : "Tax ID"), { autoComplete: "off" })
        )}
      </fieldset>
      <div className="flex justify-end">
        <SubmitButton pendingLabel={t("Saving")}>{t("Save details")}</SubmitButton>
      </div>
    </form>
  );
}

/* ---------------- Alerts ---------------- */

export function AlertsToggle({ on, email }: { on: boolean; email: string }) {
  const t = useT();
  const [value, setValue] = useState(on);
  const [pending, start] = useTransition();
  return (
    <div className="flex items-start gap-3">
      {value ? <Bell className="text-teal mt-0.5 size-5" aria-hidden /> : <BellOff className="text-ink-3 mt-0.5 size-5" aria-hidden />}
      <div className="flex-1">
        <p className="text-sm">{value ? t("Requests, decisions and payslips are emailed to {email}.", { email }) : t("Alerts only show inside HR+.")}</p>
        <Button
          size="sm"
          variant="outline"
          className="mt-2"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await setEmailAlerts(!value);
              if (r.ok) {
                setValue(!value);
                toast.success(r.message);
              }
            })
          }
        >
          {value ? t("Turn email alerts off") : t("Turn email alerts on")}
        </Button>
      </div>
    </div>
  );
}

/* ---------------- Two-step sign-in ---------------- */

function Qr({ text }: { text: string }) {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  return (
    <div
      className="w-40 rounded-lg bg-white p-2 [&_svg]:h-auto [&_svg]:w-full"
      dangerouslySetInnerHTML={{ __html: q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }) }}
    />
  );
}

export function TwoStep({ enabled }: { enabled: boolean }) {
  const t = useT();
  const [setup, setSetup] = useState<{ secret: string; url: string } | null>(null);
  const [code, setCode] = useState("");
  const [pending, start] = useTransition();
  if (enabled)
    return (
      <div className="space-y-3">
        <p className="text-teal flex items-center gap-2 text-sm font-medium">
          <ShieldCheck className="size-4" aria-hidden /> {t("On. You'll enter a code from your authenticator app when you sign in.")}
        </p>
        <div className="flex gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="numeric"
            maxLength={7}
            placeholder="123456"
            aria-label={t("Current code")}
            className="field w-32"
          />
          <Button
            variant="danger"
            disabled={pending || code.length < 6}
            onClick={() => start(async () => void (await disableTotp(code).then((r) => (r.ok ? toast.success(r.message) : toast.error(r.error)))))}
          >
            {t("Turn off")}
          </Button>
        </div>
      </div>
    );
  if (!setup)
    return (
      <div className="space-y-3">
        <p className="text-ink-2 text-sm">
          {t(
            "Add a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password) to your password, so a stolen password alone can't get in.",
          )}
        </p>
        <Button disabled={pending} onClick={() => start(async () => void (await startTotp().then((r) => r.ok && r.data && setSetup(r.data))))}>
          <ShieldCheck aria-hidden /> {t("Set up two-step sign-in")}
        </Button>
      </div>
    );
  return (
    <div className="space-y-3">
      <p className="text-ink-2 text-sm">{t("Scan this with your authenticator app, then enter the 6-digit code it shows.")}</p>
      <Qr text={setup.url} />
      <p className="text-ink-3 text-xs break-all">
        {t("Can't scan? Enter this key:")} <span className="text-ink font-mono">{setup.secret}</span>
      </p>
      <div className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          placeholder="123456"
          aria-label={t("Code")}
          className="field w-32"
        />
        <Button
          disabled={pending || code.length < 6}
          onClick={() => start(async () => void (await confirmTotp(code).then((r) => (r.ok ? toast.success(r.message) : toast.error(r.error)))))}
        >
          {t("Turn on")}
        </Button>
      </div>
    </div>
  );
}

/* ---------------- Calendar ---------------- */

export function CalendarFeed({ hasToken }: { hasToken: boolean }) {
  const t = useT();
  const [url, setUrl] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const get = (rotate: boolean) =>
    start(async () => {
      const r = await calendarLink(rotate);
      if (r.ok && r.data) setUrl(location.origin + r.data.url);
    });
  return (
    <div className="space-y-3">
      <p className="text-ink-2 text-sm">
        {t("Subscribe in Google Calendar, Outlook or Apple Calendar to see your leave, shifts and office holidays. It updates by itself.")}
      </p>
      {url ? (
        <div className="flex gap-2">
          <input readOnly value={url} className="field font-mono text-xs" aria-label={t("Calendar link")} onFocus={(e) => e.currentTarget.select()} />
          <Button
            size="icon"
            variant="outline"
            aria-label={t("Copy")}
            onClick={() => navigator.clipboard.writeText(url).then(() => toast.success(t("Copied")))}
          >
            <Copy />
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={pending} onClick={() => get(false)}>
          <CalendarDays aria-hidden /> {url ? t("Show link") : t("Get calendar link")}
        </Button>
        {hasToken || url ? (
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => get(true)}>
            <RefreshCw aria-hidden /> {t("New link (old one stops working)")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/* ---------------- Stand-in ---------------- */

export function DelegateForm({ people, current }: { people: { id: string; name: string; title: string }[]; current: { id: string; until: string } | null }) {
  const t = useT();
  const [state, action] = useActionState(setDelegate, null);
  useToastResult(state);
  return (
    <form action={action} className="space-y-3">
      <p className="text-ink-2 text-sm">{t("Pick someone to approve your team's leave, expenses and corrections until you're back.")}</p>
      <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
        <Field label={t("Stand-in")} htmlFor="delegateId">
          <select id="delegateId" name="delegateId" className="field" defaultValue={current?.id ?? ""}>
            <option value="">{t("Nobody (I approve)")}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("Until")} htmlFor="until">
          <input id="until" name="until" type="date" className="field" defaultValue={current?.until ?? ""} />
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton size="sm" pendingLabel={t("Saving")}>
          {t("Save")}
        </SubmitButton>
      </div>
    </form>
  );
}

/* ---------------- Install ---------------- */

type InstallEvent = Event & { prompt: () => Promise<void> };

export function InstallApp() {
  const t = useT();
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setInstalled(matchMedia("(display-mode: standalone)").matches);
    const on = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);
  return (
    <div className="space-y-3">
      <p className="text-ink-2 text-sm">
        {installed
          ? t("HR+ is installed on this device.")
          : t("Install HR+ on your phone or computer for one-tap clock-in and a full-screen app. On iPhone: Share, then Add to Home Screen.")}
      </p>
      <div className="flex flex-wrap gap-2">
        {evt && !installed ? (
          <Button size="sm" onClick={() => evt.prompt()}>
            <Smartphone aria-hidden /> {t("Install app")}
          </Button>
        ) : null}
        <Button asChild size="sm" variant="outline">
          <a href="/api/export/me" download>
            <Download aria-hidden /> {t("Download my data")}
          </a>
        </Button>
      </div>
    </div>
  );
}

/* ---------------- Push ---------------- */

const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

/** Turns phone/desktop push notifications on or off for this device. */
export function PushToggle() {
  const t = useT();
  const [state, setState] = useState<"unsupported" | "off" | "on" | "blocked" | "loading">("loading");
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || location.protocol !== "https:") return setState("unsupported");
    if (Notification.permission === "denied") return setState("blocked");
    navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setState(s ? "on" : "off"));
  }, []);
  const turnOn = () =>
    start(async () => {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "blocked" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(await pushPublicKey()) });
      const r = await savePushSubscription(sub.toJSON(), navigator.userAgent);
      if (r.ok) {
        setState("on");
        toast.success(r.message);
      } else toast.error(r.error);
    });
  const turnOff = () =>
    start(async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await removePushSubscription(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
    });
  return (
    <div className="flex items-start gap-3">
      <BellRing className={state === "on" ? "text-teal mt-0.5 size-5" : "text-ink-3 mt-0.5 size-5"} aria-hidden />
      <div className="flex-1 text-sm">
        <p>
          {state === "on"
            ? t("This device gets a notification for approvals, decisions, payslips and reminders.")
            : state === "blocked"
              ? t("Notifications are blocked for HR+ in this browser's settings.")
              : state === "unsupported"
                ? t("This browser can't receive notifications. On iPhone, install HR+ to your Home Screen first.")
                : t("Get a notification on this device when something needs you.")}
        </p>
        {state === "on" || state === "off" ? (
          <Button size="sm" variant="outline" className="mt-2" disabled={pending} onClick={state === "on" ? turnOff : turnOn}>
            {state === "on" ? t("Turn off on this device") : t("Turn on notifications")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
