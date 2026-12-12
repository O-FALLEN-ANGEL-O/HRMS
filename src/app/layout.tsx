import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";
import { getLang } from "@/lib/i18n/server";
import { dirOf } from "@/lib/i18n/core";

export const metadata: Metadata = {
  title: { default: "HR+", template: "%s · HR+" },
  description:
    "HR+ — people, shifts, time off, payroll in five countries, documents and e-signatures, hiring and performance in one place, for companies of any size in any country.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f9" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1528" },
  ],
};

// Applies the saved theme before paint to avoid a flash.
const themeScript = `(()=>{try{const t=localStorage.getItem('hrp-theme');const d=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d)}catch(e){}})()`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} dir={dirOf(lang)} suppressHydrationWarning>
      <body>
        <Script id="theme" strategy="beforeInteractive">
          {themeScript}
        </Script>
        {children}
      </body>
    </html>
  );
}
