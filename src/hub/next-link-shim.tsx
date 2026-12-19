"use client";

import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";
import { useHubNavigate } from "./navigation";

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string | { pathname?: string; query?: Record<string, string | number | boolean | undefined> };
  children?: ReactNode;
  prefetch?: boolean;
  replace?: boolean;
  scroll?: boolean;
}

function formatHref(href: LinkProps["href"]): string {
  if (typeof href === "string") return href;
  const pathname = href.pathname ?? "/";
  if (!href.query) return pathname;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(href.query)) {
    if (v !== undefined) params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export default function Link({
  href,
  onClick,
  children,
  prefetch,
  replace,
  scroll,
  ...rest
}: LinkProps) {
  void prefetch;
  void replace;
  void scroll;
  const navigate = useHubNavigate();
  const resolved = formatHref(href);

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    if (navigate && resolved.startsWith("/")) {
      event.preventDefault();
      navigate(resolved);
    }
  };

  return (
    <a href={resolved} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
