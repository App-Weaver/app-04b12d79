"use client";

import { useCallback, useMemo, useState } from "react";
import { LetterlineApp } from "@/components/letterline-app";
import { getLocalDateString } from "@/engine/generator";
import { HubNavigationProvider } from "./navigation";

export function HubApp() {
  const [pathname, setPathname] = useState("/");
  const initialDateStr = useMemo(() => getLocalDateString(new Date()), []);

  const navigate = useCallback((href: string) => {
    const [rawPath = "/"] = href.split("?");
    setPathname(rawPath || "/");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }, []);

  return (
    <HubNavigationProvider value={navigate}>
      <LetterlineApp initialDateStr={initialDateStr} sessionUser={null} />
      {pathname === "/auth" && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[var(--background)]/95 p-8 text-center backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Local Play Mode"
        >
          <h1 className="text-lg font-bold text-[var(--foreground)]">Local Play Mode</h1>
          <p className="max-w-sm text-sm text-[var(--muted)]">
            Cloud account sign-in is only available on the web version. Your solves, streaks, and
            collection are saved locally on this device.
          </p>
          <button
            type="button"
            onClick={() => navigate("/")}
            className="min-h-[40px] rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-bold text-[var(--primary-ink)] transition hover:opacity-90"
          >
            Back to Letterline
          </button>
        </div>
      )}
    </HubNavigationProvider>
  );
}
