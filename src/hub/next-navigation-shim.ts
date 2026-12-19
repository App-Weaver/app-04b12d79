"use client";

import { useHubNavigate } from "./navigation";

export function useRouter() {
  const navigate = useHubNavigate();
  return {
    push: (href: string) => {
      if (navigate && href.startsWith("/")) {
        navigate(href);
      } else if (typeof window !== "undefined") {
        window.location.assign(href);
      }
    },
    replace: (href: string) => {
      if (navigate && href.startsWith("/")) {
        navigate(href);
      } else if (typeof window !== "undefined") {
        window.location.replace(href);
      }
    },
    back: () => {
      if (navigate) {
        navigate("/");
      } else if (typeof window !== "undefined") {
        window.history.back();
      }
    },
    refresh: () => {},
    prefetch: () => Promise.resolve(),
  };
}

export function usePathname(): string {
  return typeof window !== "undefined" ? window.location.pathname : "/";
}

export function useSearchParams(): URLSearchParams {
  return new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
}

export function redirect(url: string): never {
  throw new Error(`next/navigation redirect(${url}) is not supported in static hub build.`);
}
