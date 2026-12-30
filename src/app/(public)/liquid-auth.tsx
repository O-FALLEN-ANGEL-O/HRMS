"use client";

import Link from "@/components/link";
import { useActionState, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AtSign, Building2, KeyRound, Loader2, LockKeyhole, Play, UserRound } from "lucide-react";
import { requestPasswordReset, signIn, signUp } from "@/app/actions/auth";
import { Turnstile } from "@/components/turnstile";
import { useT } from "@/lib/i18n/client";
import { LanguageMenu } from "@/components/language-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { panelPath, panelRows, rowOffsets, ROWS } from "@/lib/liquid";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup";
export type SignupOptions = {
  defaultCountry: string;
  countries: { code: string; name: string; flag: string }[];
  industries: { key: string; label: string }[];
  sizes: string[];
  /** Cloudflare Turnstile site key; null when the human check isn't switched on. */
  turnstile: string | null;
};

const DURATION = 1050;

/** Sign in and company sign-up on one card. A liquid blue panel sweeps across when you switch between them. */
export function LiquidAuth({ initial, signup }: { initial: Mode; signup: SignupOptions }) {
  const t = useT();
  const reduce = useReducedMotion();
  const [mode, setMode] = useState<Mode>(initial);
  const card = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const progress = useRef(initial === "signup" ? 1 : 0);
  const offsets = useRef(rowOffsets(ROWS));
  const raf = useRef(0);

  const draw = useCallback((p: number) => {
    const el = card.current;
    const pn = panel.current;
    if (!el || !pn) return;
    const { width, height } = el.getBoundingClientRect();
    if (!width) return;
    // Calm, straight rows at rest; the bow only shows while moving.
    const rows = panelRows(width, height, p, offsets.current);
    pn.style.clipPath = `path("${panelPath(rows, height)}")`;
  }, []);

  useLayoutEffect(() => {
    draw(progress.current);
    const ro = new ResizeObserver(() => draw(progress.current));
    if (card.current) ro.observe(card.current);
    return () => ro.disconnect();
  }, [draw]);

  const go = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    window.history.replaceState(null, "", next === "signin" ? "/login" : "/signup");
    document.title = `${next === "signin" ? t("Sign in") : t("Set up your company")} · HR+`;
    cancelAnimationFrame(raf.current);
    const from = progress.current;
    const to = next === "signup" ? 1 : 0;
    if (reduce) {
      progress.current = to;
      draw(to);
      return;
    }
    offsets.current = rowOffsets(ROWS);
    const start = performance.now();
    const dur = DURATION * Math.abs(to - from);
    // Linear in time; the easing and the wave live in panelRows. Going back, the left edge leads.
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / dur);
      progress.current = from + (to - from) * k;
      draw(progress.current);
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };

  const signedIn = mode === "signin";

  return (
    <div className="auth-bg relative flex min-h-dvh flex-col overflow-hidden">
      <Orb className="-top-24 -left-24 size-[340px] opacity-60" />
      <Orb className="-right-32 -bottom-40 size-[460px] opacity-50" delay={1.2} />

      <header className="relative z-10 flex items-center justify-end gap-1 px-4 py-4 sm:px-8 [&_button]:!text-white [&_button:hover]:!bg-white/10">
        <LanguageMenu />
        <ThemeToggle />
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-10">
        {/* Desktop: one card, the panel sweeps across. */}
        <div
          ref={card}
          className="bg-surface relative hidden min-h-[640px] w-full max-w-[1060px] overflow-hidden rounded-[28px] shadow-[0_40px_120px_-30px_rgb(10_20_80/0.65)] md:block"
        >
          {/* Forms underneath the panel. */}
          <div className="grid min-h-[640px] grid-cols-2">
            <section className="flex items-center justify-center px-10 py-10" aria-hidden={signedIn} inert={signedIn}>
              <AnimatePresence mode="wait">
                {!signedIn ? (
                  <Pane key="up" side="left">
                    <SignUpForm opts={signup} onSwitch={() => go("signin")} />
                  </Pane>
                ) : null}
              </AnimatePresence>
            </section>
            <section className="flex items-center justify-center px-12 py-10" aria-hidden={!signedIn} inert={!signedIn}>
              <AnimatePresence mode="wait">
                {signedIn ? (
                  <Pane key="in" side="right">
                    <SignInForm onSwitch={() => go("signup")} />
                  </Pane>
                ) : null}
              </AnimatePresence>
            </section>
          </div>

          {/* The liquid panel. */}
          <div ref={panel} className="auth-panel pointer-events-none absolute inset-0 text-white" aria-hidden>
            <motion.div
              className="absolute top-0 bottom-0 w-[50%]"
              initial={false}
              animate={{ left: signedIn ? "0%" : "50%" }}
              transition={reduce ? { duration: 0 } : { duration: DURATION / 1000, ease: [0.65, 0, 0.35, 1] }}
            >
              <Orb className="top-[46%] left-[30%] size-[220px]" />
              <Orb className="-bottom-16 -left-10 size-[200px]" delay={0.8} />
              <Orb className="right-[2%] -bottom-12 size-[120px]" delay={1.6} />
            </motion.div>
          </div>

          {/* Panel words travel with it. */}
          <motion.div
            className="pointer-events-none absolute top-0 bottom-0 w-[44%] px-12 py-11 text-white"
            initial={false}
            animate={{ left: signedIn ? "0%" : "56%" }}
            transition={reduce ? { duration: 0 } : { duration: DURATION / 1000, ease: [0.65, 0, 0.35, 1], delay: 0.08 }}
          >
            <Brand />
            <AnimatePresence mode="wait">
              <motion.div
                key={mode}
                initial={{ opacity: 0, y: 14, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -10, filter: "blur(6px)" }}
                transition={{ duration: 0.45, delay: 0.25 }}
                className="mt-14"
              >
                <h2 className="font-display text-[2.6rem] leading-[1.02] font-extrabold tracking-tight uppercase">
                  {signedIn ? t("Welcome back") : t("Hello, new team")}
                </h2>
                <p className="mt-3 text-xs font-bold tracking-[0.18em] text-white/80 uppercase">
                  {signedIn ? t("Your people, every country, one place") : t("Up and running in five minutes")}
                </p>
                <p className="mt-4 max-w-[30ch] text-sm leading-relaxed text-white/80">
                  {signedIn
                    ? t("Leave, shifts, payroll and documents are where you left them. Sign in and pick up the next thing.")
                    : t("Add offices in any country. Leave types, holidays and payroll rules come with them.")}
                </p>
              </motion.div>
            </AnimatePresence>
          </motion.div>
        </div>

        {/* Phone: the panel sits on top with a liquid edge; forms swap below. */}
        <div className="bg-surface w-full max-w-md overflow-hidden rounded-[24px] shadow-2xl md:hidden">
          <div className="auth-panel relative h-44 overflow-hidden px-6 pt-6 text-white">
            <Orb className="-right-6 -bottom-10 size-[130px]" />
            <Brand />
            <h2 className="font-display mt-6 text-2xl font-extrabold uppercase">{signedIn ? t("Welcome back") : t("Hello, new team")}</h2>
            <svg viewBox="0 0 400 40" preserveAspectRatio="none" className="text-surface absolute inset-x-0 -bottom-px h-8 w-full" aria-hidden>
              <motion.path
                fill="currentColor"
                initial={false}
                animate={{
                  d: signedIn
                    ? "M0 40 L0 22 C80 2 160 40 240 22 C300 8 360 6 400 18 L400 40 Z"
                    : "M0 40 L0 14 C60 4 120 34 200 26 C280 18 330 2 400 22 L400 40 Z",
                }}
                transition={{ duration: 0.9, ease: "easeInOut" }}
              />
            </svg>
          </div>
          <div className="px-6 pt-4 pb-7">
            <AnimatePresence mode="wait">
              {signedIn ? (
                <Pane key="in" side="right">
                  <SignInForm idp="m-" onSwitch={() => go("signup")} />
                </Pane>
              ) : (
                <Pane key="up" side="left">
                  <SignUpForm idp="m-" opts={signup} onSwitch={() => go("signin")} />
                </Pane>
              )}
            </AnimatePresence>
          </div>
        </div>
      </main>
      <nav aria-label={t("Legal")} className="relative z-10 flex flex-wrap justify-center gap-x-4 gap-y-1 pb-6 text-xs text-white/75">
        <span>© {new Date().getFullYear()} HR+</span>
        <Link href="/terms" className="hover:text-white">
          {t("Terms")}
        </Link>
        <Link href="/privacy" className="hover:text-white">
          {t("Privacy")}
        </Link>
        <Link href="/cookies" className="hover:text-white">
          {t("Cookies")}
        </Link>
        <Link href="/security" className="hover:text-white">
          {t("Security")}
        </Link>
        <a href="mailto:contact@praxel.space" className="hover:text-white">
          contact@praxel.space
        </a>
      </nav>
    </div>
  );
}

function Brand() {
  return (
    <Link href="/" className="pointer-events-auto inline-flex items-center gap-2 font-semibold">
      <span className="grid size-6 place-items-center rounded-full bg-white/95">
        <span className="font-display text-[11px] font-black text-[color:var(--brand)]">+</span>
      </span>
      HR+
    </Link>
  );
}

function Pane({ children, side }: { children: React.ReactNode; side: "left" | "right" }) {
  return (
    <motion.div
      className="w-full max-w-[400px]"
      initial={{ opacity: 0, x: side === "right" ? 40 : -40 }}
      animate={{ opacity: 1, x: 0, transition: { duration: 0.5, delay: 0.45, ease: [0.2, 0.7, 0.2, 1] } }}
      exit={{ opacity: 0, x: side === "right" ? 60 : -60, transition: { duration: 0.3 } }}
    >
      {children}
    </motion.div>
  );
}

/** A glossy globe: highlight, shade and a few meridians, drifting slowly. */
function Orb({ className, delay = 0 }: { className?: string; delay?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      aria-hidden="true"
      className={cn("auth-orb pointer-events-none absolute rounded-full", className)}
      animate={reduce ? undefined : { y: [0, -12, 0], rotate: [0, 6, 0] }}
      transition={{ duration: 9, repeat: Infinity, ease: "easeInOut", delay }}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
        <g fill="none" stroke="white" strokeOpacity="0.16" strokeWidth="0.8">
          <ellipse cx="50" cy="50" rx="18" ry="49" />
          <ellipse cx="50" cy="50" rx="36" ry="49" />
          <path d="M2 50h96" />
        </g>
      </svg>
    </motion.div>
  );
}

/* ---------------- Fields ---------------- */

function Field({
  id,
  label,
  icon,
  type = "text",
  trailing,
  error,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; icon: React.ReactNode; trailing?: React.ReactNode; error?: string }) {
  return (
    <div>
      <div
        className={cn(
          "auth-field group flex items-center gap-3 rounded-[12px] border border-transparent px-3.5 py-2 transition focus-within:border-[color:var(--brand-2)] focus-within:shadow-[0_0_0_4px_color-mix(in_oklab,var(--brand-2)_18%,transparent)]",
          error && "border-rose",
        )}
      >
        <span className="text-ink-3 group-focus-within:text-[color:var(--brand-2)] [&_svg]:size-4">{icon}</span>
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="text-ink-3 block text-[10.5px] leading-tight font-medium">
            {label}
          </label>
          <input id={id} type={type} className="w-full bg-transparent text-[0.95rem] outline-none" aria-invalid={!!error} {...props} />
        </div>
        {trailing}
      </div>
      {error ? <p className="text-rose mt-1 text-xs">{error}</p> : null}
    </div>
  );
}

function PasswordField({
  id,
  label,
  autoComplete,
  minLength,
  error,
  value,
  onChange,
}: {
  id: string;
  label: string;
  autoComplete: string;
  minLength?: number;
  error?: string;
  value?: string;
  onChange?: (v: string) => void;
}) {
  const t = useT();
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  return (
    <div>
      <Field
        id={id}
        name="password"
        label={label}
        icon={<LockKeyhole />}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        minLength={minLength}
        required
        error={error}
        onKeyUp={(e) => setCaps(e.getModifierState?.("CapsLock") ?? false)}
        {...(onChange ? { value, onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value) } : {})}
        trailing={
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="auth-link text-[11px] font-bold tracking-wider uppercase"
            aria-pressed={show}
            aria-controls={id}
          >
            {show ? t("Hide") : t("Show")}
          </button>
        }
      />
      {caps ? <p className="text-marigold-ink mt-1 text-xs">{t("Caps Lock is on.")}</p> : null}
    </div>
  );
}

function Primary({ children, pending }: { children: React.ReactNode; pending: string }) {
  const { pending: busy } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={busy}
      aria-busy={busy}
      className="auth-primary relative flex h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-[12px] font-semibold text-white disabled:opacity-80"
    >
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {busy ? pending : children}
    </button>
  );
}

function Shake({ on, children }: { on: unknown; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const [k, setK] = useState(0);
  useEffect(() => {
    if (on) setK((x) => x + 1);
  }, [on]);
  return (
    <motion.div key={k} animate={reduce || !k ? undefined : { x: [0, -8, 8, -5, 5, 0] }} transition={{ duration: 0.4 }}>
      {children}
    </motion.div>
  );
}

/** One h1 per page: the phone copy of a form uses h2. */
function Heading({ idp, children }: { idp: string; children: React.ReactNode }) {
  const H = idp ? "h2" : "h1";
  return <H className="font-display text-[2rem] font-bold tracking-tight">{children}</H>;
}

/* ---------------- Sign in ---------------- */

function SignInForm({ onSwitch, idp = "" }: { onSwitch: () => void; idp?: string }) {
  const t = useT();
  const [state, action] = useActionState(signIn, null);
  const [forgot, setForgot] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const needCode = !!(state && !state.ok && state.needCode);
  const error = state && !state.ok ? state.error : null;
  return (
    <div>
      <Heading idp={idp}>{t("Sign in")}</Heading>
      <p className="text-ink-2 mt-1 text-sm">{t("Use the email your company added you with.")}</p>
      {forgot ? (
        <ResetPanel idp={idp} onBack={() => setForgot(false)} />
      ) : (
        <Shake on={state}>
          <form action={action} className="mt-7 space-y-3.5">
            <Field
              id={`${idp}email`}
              name="email"
              type="email"
              label={t("Work email")}
              icon={<AtSign />}
              autoComplete="email"
              required
              placeholder="you@company.com"
            />
            <PasswordField id={`${idp}password`} label={t("Password")} autoComplete="current-password" />
            <div className="flex items-center justify-between text-xs">
              <label className="text-ink-2 flex cursor-pointer items-center gap-2">
                <input type="checkbox" name="remember" defaultChecked className="size-3.5 accent-[color:var(--brand-2)]" />
                {t("Remember me")}
              </label>
              <button type="button" onClick={() => setForgot((f) => !f)} className="auth-link font-semibold hover:underline" aria-expanded={forgot}>
                {t("Forgot password?")}
              </button>
            </div>
            {error ? (
              <p role="alert" className="bg-rose-soft text-rose rounded-[10px] px-3 py-2 text-sm">
                {t(error)}
              </p>
            ) : null}
            <Primary pending={t("Signing in")}>{t("Sign in")}</Primary>
          </form>
        </Shake>
      )}
      <div className="text-ink-3 my-4 flex items-center gap-3 text-xs">
        <span className="bg-line h-px flex-1" />
        {t("or")}
        <span className="bg-line h-px flex-1" />
      </div>
      <Link
        href="/#try"
        className="border-line-strong hover:bg-surface-2 flex h-11 w-full items-center justify-center gap-2 rounded-[12px] border text-sm font-semibold"
      >
        <Play className="auth-link size-4" aria-hidden />
        {t("Explore the live demo")}
      </Link>
      <p className="text-ink-2 mt-6 text-center text-sm">
        {t("New to HR+?")}{" "}
        <button type="button" onClick={onSwitch} className="auth-link font-semibold hover:underline">
          {t("Set up your company")}
        </button>
      </p>
    </div>
  );
}

function ResetPanel({ idp, onBack }: { idp: string; onBack: () => void }) {
  const t = useT();
  const [state, action] = useActionState(requestPasswordReset, null);
  return (
    <form action={action} className="mt-7 space-y-3.5">
      <p className="text-ink-2 text-sm">{t("Enter your work email and we'll send you a link to set a new password.")}</p>
      <Field
        id={`${idp}reset-email`}
        name="email"
        type="email"
        label={t("Work email")}
        icon={<AtSign />}
        autoComplete="email"
        required
        placeholder="you@company.com"
      />
      {state?.ok ? (
        <p role="status" className="bg-teal-soft text-teal rounded-[10px] px-3 py-2 text-sm">
          {t(state.message!)}
        </p>
      ) : state?.error ? (
        <p role="alert" className="bg-rose-soft text-rose rounded-[10px] px-3 py-2 text-sm">
          {t(state.error)}
        </p>
      ) : null}
      <Primary pending={t("Sending")}>{t("Email me a reset link")}</Primary>
      <button type="button" onClick={onBack} className="auth-link w-full text-center text-sm font-semibold hover:underline">
        {t("Back to sign in")}
      </button>
    </form>
  );
}

/* ---------------- Sign up ---------------- */

function SignUpForm({ opts, onSwitch, idp = "" }: { opts: SignupOptions; onSwitch: () => void; idp?: string }) {
  const t = useT();
  const [state, action] = useActionState(signUp, null);
  const err = (k: string) => (state && !state.ok ? state.fieldErrors?.[k] : undefined);
  const select = "auth-field w-full rounded-[12px] border border-transparent px-3 pt-5 pb-1.5 text-[0.95rem] outline-none focus:border-[color:var(--brand-2)]";
  return (
    <div>
      <Heading idp={idp}>{t("Set up your company")}</Heading>
      <p className="text-ink-2 mt-1 text-sm">{t("Free for up to 10 people, with a 30-day Growth trial. Offices, people and policies come next.")}</p>
      <Shake on={state}>
        <form action={action} className="mt-6 space-y-3" noValidate>
          <Field
            id={`${idp}company`}
            name="company"
            label={t("Company name")}
            icon={<Building2 />}
            autoComplete="organization"
            required
            error={err("company")}
          />
          <div className="grid grid-cols-2 gap-3">
            <div className="relative">
              <label htmlFor={`${idp}country`} className="text-ink-3 pointer-events-none absolute start-3 top-1.5 text-[10.5px] font-medium">
                {t("Headquarters")}
              </label>
              <select id={`${idp}country`} name="country" className={select} defaultValue={opts.defaultCountry}>
                {opts.countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="relative">
              <label htmlFor={`${idp}size`} className="text-ink-3 pointer-events-none absolute start-3 top-1.5 text-[10.5px] font-medium">
                {t("People")}
              </label>
              <select id={`${idp}size`} name="size" className={select} defaultValue="11-50">
                {opts.sizes.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="relative">
            <label htmlFor={`${idp}industry`} className="text-ink-3 pointer-events-none absolute start-3 top-1.5 text-[10.5px] font-medium">
              {t("Industry")}
            </label>
            <select id={`${idp}industry`} name="industry" className={select} defaultValue="technology">
              {opts.industries.map((i) => (
                <option key={i.key} value={i.key}>
                  {t(i.label)}
                </option>
              ))}
            </select>
          </div>
          <Field id={`${idp}name`} name="name" label={t("Your name")} icon={<UserRound />} autoComplete="name" required error={err("name")} />
          <Field id={`${idp}email`} name="email" type="email" label={t("Work email")} icon={<AtSign />} autoComplete="email" required error={err("email")} />
          <PasswordField id={`${idp}password`} label={t("Password (10+ characters)")} autoComplete="new-password" minLength={10} error={err("password")} />
          <Turnstile siteKey={opts.turnstile} />
          {state && !state.ok && !state.fieldErrors ? (
            <p role="alert" className="bg-rose-soft text-rose rounded-[10px] px-3 py-2 text-sm">
              {t(state.error)}
            </p>
          ) : null}
          <p className="text-ink-3 text-xs">
            {t("By creating a company you agree to the")}{" "}
            <Link href="/terms" className="auth-link underline">
              {t("Terms")}
            </Link>{" "}
            {t("and")}{" "}
            <Link href="/privacy" className="auth-link underline">
              {t("Privacy policy")}
            </Link>
            .
          </p>
          <Primary pending={t("Creating your company")}>
            <KeyRound className="size-4" aria-hidden />
            {t("Create company")}
          </Primary>
        </form>
      </Shake>
      <p className="text-ink-2 mt-5 text-center text-sm">
        {t("Already on HR+?")}{" "}
        <button type="button" onClick={onSwitch} className="auth-link font-semibold hover:underline">
          {t("Sign in")}
        </button>
      </p>
    </div>
  );
}
