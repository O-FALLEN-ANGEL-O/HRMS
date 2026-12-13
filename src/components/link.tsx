"use client";

import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { forwardRef, type ComponentProps } from "react";

/**
 * Next's Link, but it prefetches on intent (hover, focus, touch) instead of
 * whenever a link scrolls into view. A directory page with 40 people would
 * otherwise send 40 background requests per visit, and every request counts
 * against the Workers plan.
 */
export const Link = forwardRef<HTMLAnchorElement, ComponentProps<typeof NextLink>>(function Link(
  { prefetch, onMouseEnter, onFocus, onTouchStart, href, ...rest },
  ref,
) {
  const router = useRouter();
  const target = typeof href === "string" ? href : (href.pathname ?? "");
  const warm = () => {
    if (prefetch !== false && target.startsWith("/") && !target.startsWith("/api/")) router.prefetch(target);
  };
  return (
    <NextLink
      ref={ref}
      href={href}
      prefetch={prefetch === true ? true : false}
      onMouseEnter={(e) => {
        warm();
        onMouseEnter?.(e);
      }}
      onFocus={(e) => {
        warm();
        onFocus?.(e);
      }}
      onTouchStart={(e) => {
        warm();
        onTouchStart?.(e);
      }}
      {...rest}
    />
  );
});

export default Link;
