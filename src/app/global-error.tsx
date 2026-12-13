"use client";

/**
 * Last resort when the root layout itself fails. App styles and fonts may be
 * missing, so it carries its own stylesheet: the same night sky as the other
 * error pages, animated in CSS.
 */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const stars = Array.from({ length: 70 }, (_, i) => ({ x: (i * 137.5) % 100, y: (i * 61.8) % 100, d: (i % 7) * 0.5 }));
  return (
    <html lang="en">
      <body>
        <style>{`
          body{margin:0;min-height:100dvh;display:grid;place-items:center;background:linear-gradient(#070b1c,#141c3a);color:#fff;font-family:ui-sans-serif,system-ui,sans-serif;text-align:center;padding:24px;overflow:hidden}
          .s{position:fixed;width:2px;height:2px;border-radius:50%;background:#fff;opacity:.5;animation:tw 4s ease-in-out infinite}
          .code{font-weight:200;font-size:clamp(5rem,18vw,10rem);line-height:1;letter-spacing:-.04em;margin:0;animation:up .8s .1s both}
          h1{font-weight:400;font-size:clamp(1.4rem,4vw,2.2rem);margin:12px 0 8px;animation:up .8s .22s both}
          p{color:rgba(255,255,255,.65);max-width:34ch;margin:0 auto 28px;animation:up .8s .34s both}
          button{font:inherit;font-size:.7rem;font-weight:600;letter-spacing:.24em;text-transform:uppercase;color:#fff;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.35);padding:14px 22px;cursor:pointer;animation:up .8s .46s both}
          @keyframes tw{50%{opacity:.12}} @keyframes up{from{opacity:0;transform:translateY(14px)}}
          @media (prefers-reduced-motion:reduce){*{animation:none!important}}
        `}</style>
        {stars.map((s, i) => (
          <span key={i} className="s" style={{ left: `${s.x}%`, top: `${s.y}%`, animationDelay: `${s.d}s` }} aria-hidden />
        ))}
        <main>
          <p className="code" aria-hidden>
            500
          </p>
          <h1>HR+ lost the thread.</h1>
          <p>Nothing you saved is lost. Reload to carry on.</p>
          <button onClick={() => reset()}>Reload</button>
        </main>
      </body>
    </html>
  );
}
