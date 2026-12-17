"use client";

import type { PlayerState } from "@/engine/types";
import type { SolveRecord } from "@/lib/letterline-db";

export type ThemeMode = "light" | "dark" | "contrast";

export interface SavedBoardState {
  state: PlayerState;
  elapsedSeconds: number;
  hintsUsed: number;
  solved: boolean;
  started?: boolean;
  updatedAt: number;
}

const SOLVES_KEY = "letterline:solves:v1";
const BOARD_PREFIX = "letterline:board:v1:";
const PREFS_KEY = "letterline:prefs:v1";
const PLAYER_ID_KEY = "letterline:player-id:v1";

export interface UserPrefs {
  theme: ThemeMode;
  muted: boolean;
  tipDismissed: boolean;
  tutorialSeen: boolean;
  displayName: string;
  installPromptTarget: number | null;
  installPromptDismissed: boolean;
}

const DEFAULT_PREFS: UserPrefs = {
  theme: "light",
  muted: false,
  tipDismissed: false,
  tutorialSeen: false,
  displayName: "",
  installPromptTarget: null,
  installPromptDismissed: false,
};

export function getOrCreatePlayerId(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(PLAYER_ID_KEY);
    if (existing && /^[A-Za-z0-9_-]{8,48}$/.test(existing)) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().replace(/-/g, "")
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(PLAYER_ID_KEY, generated);
    return generated;
  } catch {
    return "";
  }
}

export function loadPrefs(): UserPrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserPrefs>;
    return {
      theme:
        parsed.theme === "dark" || parsed.theme === "contrast" ? parsed.theme : "light",
      muted: Boolean(parsed.muted),
      tipDismissed: Boolean(parsed.tipDismissed),
      tutorialSeen: Boolean(parsed.tutorialSeen),
      displayName: typeof parsed.displayName === "string" ? parsed.displayName.slice(0, 24) : "",
      installPromptTarget:
        typeof parsed.installPromptTarget === "number" &&
        Number.isFinite(parsed.installPromptTarget) &&
        parsed.installPromptTarget > 0
          ? Math.floor(parsed.installPromptTarget)
          : null,
      installPromptDismissed: Boolean(parsed.installPromptDismissed),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: UserPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadBoardState(puzzleId: string): SavedBoardState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${BOARD_PREFIX}${puzzleId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedBoardState;
    if (!parsed?.state || !Array.isArray(parsed.state.edges) || !Array.isArray(parsed.state.crossed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveBoardState(puzzleId: string, saved: SavedBoardState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${BOARD_PREFIX}${puzzleId}`, JSON.stringify(saved));
  } catch {
    // Ignore quota errors
  }
}

export function loadSolves(): SolveRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SOLVES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SolveRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveSolves(solves: SolveRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOLVES_KEY, JSON.stringify(solves));
  } catch {
    // Ignore quota errors
  }
}

export function mergeSolves(
  local: SolveRecord[],
  remote: SolveRecord[],
): SolveRecord[] {
  const map = new Map<string, SolveRecord>();
  for (const s of [...local, ...remote]) {
    const existing = map.get(s.puzzleId);
    if (!existing) {
      map.set(s.puzzleId, s);
    } else {
      map.set(s.puzzleId, {
        ...existing,
        phrase: existing.phrase ?? s.phrase ?? null,
        solveSeconds: Math.min(existing.solveSeconds, s.solveSeconds),
        hintsUsed: Math.min(existing.hintsUsed, s.hintsUsed),
        solvedAt:
          existing.solvedAt < s.solvedAt ? existing.solvedAt : s.solvedAt,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    b.solvedAt.localeCompare(a.solvedAt),
  );
}
