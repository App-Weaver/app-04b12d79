import type { SolveRecord } from "@/lib/letterline-db";
import { TIER_ORDER, type Tier } from "../engine/types";

export type GameProgressStatus = "unplayed" | "in-progress" | "solved";

export interface GameProgressMetrics {
  solveSeconds?: number;
  score?: number;
  hintsUsed?: number;
  moves?: number;
  medal?: string;
}

export interface GameProgressReport {
  date: string;
  puzzleId?: string;
  status: GameProgressStatus;
  summaryNote?: string;
  metrics?: GameProgressMetrics;
  updatedAt: string;
}

const TIER_LABEL: Record<Tier, string> = {
  warmup: "Warmup",
  standard: "Standard",
  challenge: "Challenge",
  genius: "Genius",
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function formatDurationNote(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins <= 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

function getCutoffDateStr(days: number, referenceDate: Date): string {
  const clamped = Math.max(1, Math.min(60, Math.floor(days)));
  const cutoff = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate() - (clamped - 1),
    ),
  );
  const y = cutoff.getUTCFullYear();
  const m = String(cutoff.getUTCMonth() + 1).padStart(2, "0");
  const d = String(cutoff.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildDayProgressReports(
  dateStr: string,
  solves: SolveRecord[],
): GameProgressReport[] {
  if (!DATE_RE.test(dateStr)) return [];

  const bestByTier = new Map<Tier, { seconds: number; hints: number; solvedAt: string }>();
  for (const s of solves) {
    if ((s.mode !== "daily" && s.mode !== "archive") || s.dateStr !== dateStr) continue;
    const best = bestByTier.get(s.tier);
    const seconds = Number.isFinite(s.solveSeconds) ? s.solveSeconds : Infinity;
    const hints = Number.isFinite(s.hintsUsed) ? s.hintsUsed : Infinity;
    bestByTier.set(s.tier, {
      seconds: Math.min(best?.seconds ?? Infinity, seconds),
      hints: Math.min(best?.hints ?? Infinity, hints),
      solvedAt: best && best.solvedAt > s.solvedAt ? best.solvedAt : s.solvedAt,
    });
  }

  return TIER_ORDER.flatMap((tier): GameProgressReport[] => {
    const best = bestByTier.get(tier);
    if (!best) return [];
    const solveSeconds = Number.isFinite(best.seconds) ? best.seconds : 0;
    const hintsUsed = Number.isFinite(best.hints) ? best.hints : 0;
    return [{
      date: dateStr,
      puzzleId: tier,
      status: "solved",
      summaryNote: formatDurationNote(solveSeconds),
      metrics: {
        solveSeconds,
        hintsUsed,
        medal: hintsUsed === 0 ? `${TIER_LABEL[tier]} · Flawless` : TIER_LABEL[tier],
      },
      updatedAt: best.solvedAt,
    }];
  });
}

export function buildDailyProgressReports(
  solves: SolveRecord[],
  options?: { days?: number; referenceDate?: Date },
): GameProgressReport[] {
  const days = options?.days ?? 14;
  const referenceDate = options?.referenceDate ?? new Date();
  // Allow 1 day of timezone slack beyond UTC so local dates are never clipped.
  const cutoff = getCutoffDateStr(days + 1, referenceDate);

  const solvesByDate = new Map<string, SolveRecord[]>();
  for (const s of solves) {
    if (
      (s.mode === "daily" || s.mode === "archive") &&
      typeof s.dateStr === "string" &&
      DATE_RE.test(s.dateStr) &&
      s.dateStr >= cutoff
    ) {
      const daySolves = solvesByDate.get(s.dateStr);
      if (daySolves) {
        daySolves.push(s);
      } else {
        solvesByDate.set(s.dateStr, [s]);
      }
    }
  }

  return [...solvesByDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .flatMap(([dateStr, daySolves]) => buildDayProgressReports(dateStr, daySolves));
}
