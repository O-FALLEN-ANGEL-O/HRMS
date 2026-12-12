import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";
import { getLang } from "@/lib/i18n/server";
import { dirOf } from "@/lib/i18n/core";
import { ServiceWorker } from "@/components/sw-register";

const DESCRIPTION =
  "HR software for companies in any country: people, shifts, time off, local payroll, documents with e-signatures, hiring and reviews in one place, with an assistant that knows your policies.";

export const metadata: Metadata = {
  metadataBase: new URL("https://hr.praxel.space"),
  title: { default: "HR+ · HR for teams in every country", template: "%s · HR+" },
  description: DESCRIPTION,
  applicationName: "HR+",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "HR+",
    url: "/",
    title: "HR+ · HR for teams in every country",
    description: DESCRIPTION,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "HR+: people, shifts, payroll and documents for teams in every country" }],
  },
  twitter: { card: "summary_large_image", title: "HR+ · HR for teams in every country", description: DESCRIPTION, images: ["/og.png"] },
  formatDetection: { telephone: false },
  appleWebApp: { capable: true, title: "HR+", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f9" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1528" },
  ],
};

// Applies the saved theme before paint to avoid a flash.
const themeScript = `(()=>{try{const r=document.documentElement;const s=localStorage.getItem('hrp-scheme');if(s==='harbor'||s==='grove'||s==='marigold')r.dataset.scheme=s;const t=localStorage.getItem('hrp-theme');const d=t==='dark'||((!t||t==='system')&&matchMedia('(prefers-color-scheme: dark)').matches);r.classList.toggle('dark',d)}catch(e){}})()`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} dir={dirOf(lang)} suppressHydrationWarning>
      <body>
        <Script id="theme" strategy="beforeInteractive">
          {themeScript}
        </Script>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
