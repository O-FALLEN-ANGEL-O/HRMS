"use client";

/**
 * Last resort when the root layout itself fails. No app styles or fonts are
 * guaranteed here, so it carries its own small stylesheet and CSS animation.
 */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <style>{`
          :root{color-scheme:light dark;--bg:#f5f6f9;--ink:#18203a;--muted:#4a536e;--acc:#e39b12;--card:#fff;--line:#dfe3ec}
          @media (prefers-color-scheme:dark){:root{--bg:#0f1528;--ink:#eceff7;--muted:#b0b7cb;--card:#18203a;--line:#2b3552}}
          body{margin:0;min-height:100dvh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font-family:system-ui,sans-serif;text-align:center;padding:24px}
          .ring{width:96px;height:96px;margin:0 auto 20px;border-radius:50%;border:8px solid var(--line);border-top-color:var(--acc);animation:spin 1.6s linear infinite}
          h1{font-size:1.5rem;margin:0 0 8px;animation:up .5s .1s both} p{color:var(--muted);max-width:34ch;margin:0 auto 20px;animation:up .5s .2s both}
          button{font:inherit;background:var(--ink);color:var(--bg);border:0;border-radius:8px;padding:10px 18px;cursor:pointer;animation:up .5s .3s both}
          @keyframes spin{to{transform:rotate(360deg)}} @keyframes up{from{opacity:0;transform:translateY(12px)}}
          @media (prefers-reduced-motion:reduce){*{animation:none!important}}
        `}</style>
        <main>
          <div className="ring" aria-hidden />
          <h1>HR+ hit a snag</h1>
          <p>Nothing you saved is lost. Reload to carry on.</p>
          <button onClick={() => reset()}>Reload</button>
        </main>
      </body>
    </html>
  );
}
