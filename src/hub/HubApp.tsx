"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LetterlineApp } from "@/components/letterline-app";
import { getLocalDateString } from "@/engine/generator";
import {
  createHubBridge,
  isEmbeddedInHub,
  setHubAuthToken,
  type HubAuthSession,
} from "@/lib/hub-bridge";
import { HubNavigationProvider } from "./navigation";

export function HubApp() {
  const [pathname, setPathname] = useState("/");
  const [hubSession, setHubSession] = useState<HubAuthSession | null>(null);
  const initialDateStr = useMemo(() => getLocalDateString(new Date()), []);
  const [initialArchiveDate] = useState(() =>
    new URLSearchParams(window.location.search).get("archive"),
  );
  const embedded = useMemo(() => isEmbeddedInHub(), []);
  const [authResolved, setAuthResolved] = useState(!embedded);
  const backButtonRef = useRef<HTMLButtonElement | null>(null);
  const bridgeRef = useRef<ReturnType<typeof createHubBridge> | null>(null);

  useEffect(() => {
    const bridge = createHubBridge();
    bridgeRef.current = bridge;
    let active = true;

    void bridge
      .getAuthSession()
      .then((session) => {
        if (!active) return;
        setHubAuthToken(session?.accessToken ?? null);
        setHubSession(session);
      })
      .finally(() => {
        if (active) setAuthResolved(true);
      });

    const unsubAuth = bridge.onAuthChange((session) => {
      if (!active) return;
      setHubAuthToken(session?.accessToken ?? null);
      setHubSession(session);
    });

    return () => {
      active = false;
      unsubAuth();
      bridge.destroy();
      bridgeRef.current = null;
    };
  }, []);

  const navigate = useCallback((href: string) => {
    const [rawPath = "/"] = href.split("?");
    setPathname(rawPath || "/");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }, []);

  useEffect(() => {
    if (pathname !== "/auth") return;
    backButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        navigate("/");
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [pathname, navigate]);

  const sessionUser = hubSession
    ? {
        id: hubSession.user.id,
        email: hubSession.user.email,
        name: hubSession.user.name,
      }
    : null;

  if (!authResolved) {
    return null;
  }

  return (
    <HubNavigationProvider value={navigate}>
      <div className="contents" inert={pathname === "/auth"}>
        <LetterlineApp
          key={sessionUser?.id ?? "guest"}
          initialDateStr={initialDateStr}
          initialArchiveDate={initialArchiveDate}
          sessionUser={sessionUser}
        />
      </div>
      {pathname === "/auth" && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[var(--background)]/95 p-8 text-center backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Game Hub Account"
        >
          <h1 className="text-lg font-bold text-[var(--foreground)]">
            {sessionUser ? `Signed in as ${sessionUser.name || sessionUser.email}` : "Game Hub Account"}
          </h1>
          <p className="max-w-sm text-sm text-[var(--muted)]">
            {sessionUser
              ? "Your Game Hub account is automatically syncing your Inkplot solves and streaks. Manage your account from the Game Hub lobby."
              : "Sign in from the Game Hub lobby to sync your Inkplot solves and streaks across devices."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {embedded && (
              <button
                type="button"
                onClick={() => bridgeRef.current?.exitToHub()}
                className="min-h-[40px] rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-bold text-[var(--foreground)] transition hover:opacity-90"
              >
                Open Game Hub Lobby
              </button>
            )}
            <button
              ref={backButtonRef}
              type="button"
              onClick={() => navigate("/")}
              className="min-h-[40px] rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-bold text-[var(--primary-ink)] transition hover:opacity-90"
            >
              Back to Inkplot
            </button>
          </div>
        </div>
      )}
    </HubNavigationProvider>
  );
}
