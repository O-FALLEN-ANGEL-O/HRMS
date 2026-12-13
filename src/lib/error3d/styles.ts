/** Shared styles for every HR+ error page: the static ones and the in-app ones. */
export const ERROR_CSS = `
:root{--top:#070b1c;--accent:#f3b23a}
html[data-scheme=harbor]{--top:#04131d;--accent:#6ea0ff}
html[data-scheme=grove]{--top:#08140f;--accent:#ee8a5c}
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:var(--top);color:#fff;color-scheme:dark}
body{font-family:"Bricolage Grotesque",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden}
canvas{position:fixed;inset:0;width:100%;height:100%;touch-action:none}
.top{position:fixed;inset:0 0 auto;display:flex;justify-content:space-between;align-items:center;padding:max(20px,env(safe-area-inset-top)) 22px 0;font-size:.68rem;font-weight:500;letter-spacing:.28em;text-transform:uppercase;pointer-events:none;z-index:2}
.top a{color:rgba(255,255,255,.82);text-decoration:none;display:inline-flex;align-items:center;gap:10px;pointer-events:auto}
.top .dot{color:rgba(255,255,255,.4)} .top .code{color:rgba(255,255,255,.5)}
main{position:fixed;inset:0;z-index:1;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;text-align:left;padding:80px 0 90px 8vw;pointer-events:none;text-shadow:0 2px 24px rgba(0,0,0,.55);overflow:auto}
main>*{max-width:min(44vw,560px)}
body[data-family=storm] main{align-items:center;text-align:center;padding:80px 22px 90px}
body[data-family=storm] main>*{max-width:640px}
.big{margin:0;font-weight:200;font-size:clamp(4.2rem,11vw,10rem);line-height:.95;letter-spacing:-.04em;color:rgba(255,255,255,.95);text-shadow:0 0 60px rgba(255,255,255,.2)}
h1{margin:14px 0 0;font-weight:400;font-size:clamp(1.45rem,4.4vw,2.4rem);letter-spacing:-.01em;max-width:22ch}
.body{margin:12px 0 0;max-width:40ch;color:rgba(255,255,255,.68);font-size:.95rem;line-height:1.6}
.actions{margin-top:30px;display:flex;flex-wrap:wrap;gap:14px 26px;align-items:center;pointer-events:auto}
body[data-family=storm] .actions{justify-content:center}body[data-family=storm] .body{margin-left:auto;margin-right:auto}
.btn{display:inline-flex;align-items:center;gap:10px;height:44px;padding:0 20px;border:1px solid rgba(255,255,255,.38);background:rgba(255,255,255,.05);color:#fff;font:inherit;font-size:.7rem;font-weight:600;letter-spacing:.24em;text-transform:uppercase;cursor:pointer;text-decoration:none;backdrop-filter:blur(4px)}
.btn:hover{border-color:rgba(255,255,255,.75);background:rgba(255,255,255,.1)}
.link{color:rgba(255,255,255,.62);font-size:.7rem;font-weight:600;letter-spacing:.24em;text-transform:uppercase;text-decoration:none}
.link:hover{color:#fff}
.btn:focus-visible,.link:focus-visible,summary:focus-visible{outline:2px solid #fff;outline-offset:4px}
.captcha{margin-top:26px;pointer-events:auto;background:rgba(255,255,255,.96);color:#111;border-radius:12px;padding:14px;min-height:72px;text-shadow:none}
details{margin-top:28px;max-width:min(560px,92vw);pointer-events:auto;text-shadow:none;font-size:.8rem;color:rgba(255,255,255,.6)}
summary{cursor:pointer;letter-spacing:.2em;text-transform:uppercase;font-size:.65rem}
#cf-details{margin-top:12px;text-align:left;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:14px;max-height:40vh;overflow:auto}
#cf-details *{color:inherit!important;background:none!important;font-family:inherit!important;max-width:100%}
#cf-details h1,#cf-details h2{font-size:1rem!important;margin:.3em 0!important}
.foot{position:fixed;left:22px;right:22px;bottom:max(16px,env(safe-area-inset-bottom));display:flex;justify-content:space-between;gap:12px;font-size:.62rem;letter-spacing:.2em;text-transform:uppercase;color:rgba(255,255,255,.38);pointer-events:none;z-index:2}
.pip{position:fixed;right:12%;bottom:-14px;width:92px;z-index:1;animation:float 4s ease-in-out infinite,peek 1s 1s both cubic-bezier(.3,1.4,.5,1)}
.pip .eyes{transform-origin:50px 47px;animation:blink 5s infinite}
body[data-family=shield] .pip path,body[data-family=storm] .pip path,body[data-family=memory] .pip path,body[data-family=lock] .pip path{d:path("M42 61q8 -5 16 0")}
@keyframes float{50%{translate:0 -6px}}
@keyframes peek{from{transform:translateY(90px)}}
@keyframes blink{0%,46%,50%,100%{transform:scaleY(1)}48%{transform:scaleY(.1)}}
.rise{animation:rise .8s both cubic-bezier(.22,1,.36,1)}
.r1{animation-delay:.25s}.r2{animation-delay:.37s}.r3{animation-delay:.49s}.r4{animation-delay:.61s}
@keyframes rise{from{opacity:0;transform:translateY(16px);filter:blur(6px)}}
@media (max-width:899px){main{align-items:center;text-align:center;justify-content:flex-end;padding:56vh 22px 104px}main>*{max-width:560px}.body{margin-left:auto;margin-right:auto}.actions{justify-content:center}.big{font-size:clamp(3.6rem,17vw,6.5rem)}.pip{right:50%;margin-right:-40px;width:80px}.foot .hint{display:none}.top{padding-left:18px;padding-right:18px}.top .code{display:none}body[data-family=storm] main{justify-content:center;padding-top:80px}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
[hidden]{display:none!important}
`;

/**
 * The same styles scoped under one class, for error pages shown inside the
 * app: `html`, `body` and `:root` become the wrapper, and every other
 * selector is prefixed, so nothing leaks into the rest of HR+.
 */
export function scopedErrorCss(scope: string) {
  const css = ERROR_CSS.replace(/\n/g, "");
  const prefix = (sel: string) =>
    sel
      .split(",")
      .map((s) => {
        const t = s.trim();
        if (!t) return t;
        if (/^(html|body|:root)$/.test(t)) return scope;
        if (/^html\[/.test(t)) return `${t} ${scope}`;
        const m = t.match(/^body(\[[^\]]+\])(.*)$/);
        if (m) return `${scope}${m[1]}${m[2]}`;
        return `${scope} ${t}`;
      })
      .join(",");
  const walk = (src: string): string => {
    let res = "";
    let k = 0;
    while (k < src.length) {
      const open = src.indexOf("{", k);
      if (open < 0) break;
      const head = src.slice(k, open).trim();
      let depth = 0;
      let end = open;
      for (let j = open; j < src.length; j++) {
        if (src[j] === "{") depth++;
        else if (src[j] === "}" && --depth === 0) {
          end = j;
          break;
        }
      }
      const body = src.slice(open + 1, end);
      if (head.startsWith("@keyframes")) res += `${head}{${body}}`;
      else if (head.startsWith("@media")) res += `${head}{${walk(body)}}`;
      else res += `${prefix(head)}{${body}}`;
      k = end + 1;
    }
    return res;
  };
  return walk(css);
}
