"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Rolls each digit of a number up into place, like an odometer, the first time it scrolls into view.
 * Anything that isn't a digit (₹, commas, %, "h") stays still. Screen readers get the plain text.
 */
let loaded = false;

export function Odometer({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Server HTML shows the real number. After the first page load, numbers that appear (or scroll in)
  // start at zero and roll up; ones already on screen at load stay put, so nothing flickers.
  const [shown, setShown] = useState(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const r = el.getBoundingClientRect();
    const onScreen = r.top < innerHeight && r.bottom > 0;
    if (onScreen && !loaded) return;
    setShown(false);
  }, []);
  useEffect(() => {
    loaded = true;
    const el = ref.current;
    if (!el || shown) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
          io.disconnect();
        }
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shown]);
  if (!/\d/.test(text)) return <>{text}</>;
  let d = 0;
  return (
    <span ref={ref} className="odo" aria-label={text} role="text">
      {[...text].map((ch, i) => {
        if (!/\d/.test(ch))
          return (
            <span key={i} aria-hidden>
              {ch}
            </span>
          );
        const n = Number(ch);
        const idx = d++;
        return (
          <span key={i} className="odo-col" aria-hidden>
            <span className="odo-strip" style={{ transform: `translateY(-${shown ? n * 1.15 : 0}em)`, ["--i" as string]: idx }}>
              {"0123456789".split("").map((x) => (
                <span key={x}>{x}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
