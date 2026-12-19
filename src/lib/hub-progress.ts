import type { SolveRecord } from "@/lib/letterline-db";
import type { Tier } from "@/engine/types";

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
  status: GameProgressStatus;
  summaryNote?: string;
  metrics?: GameProgressMetrics;
  updatedAt: string;
}

const TIER_RANK: Record<Tier, number> = {
  warmup: 1,
  standard: 2,
  challenge: 3,
  genius: 4,
};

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

export function buildDayProgressReport(
  dateStr: string,
  solves: SolveRecord[],
): GameProgressReport | null {
  if (!DATE_RE.test(dateStr)) return null;

  const daySolves = solves.filter(
    (s) =>
      (s.mode === "daily" || s.mode === "archive") &&
      s.dateStr === dateStr,
  );
  if (daySolves.length === 0) return null;

  let fastestSeconds = Number.POSITIVE_INFINITY;
  let minHints = Number.POSITIVE_INFINITY;
  let highestTier: Tier = daySolves[0]!.tier;
  let latestSolvedAt = daySolves[0]!.solvedAt;
  const solvedTiers = new Set<Tier>();

  for (const s of daySolves) {
    solvedTiers.add(s.tier);
    if (s.solveSeconds < fastestSeconds) {
      fastestSeconds = s.solveSeconds;
    }
    if (s.hintsUsed < minHints) {
      minHints = s.hintsUsed;
    }
    if ((TIER_RANK[s.tier] ?? 0) > (TIER_RANK[highestTier] ?? 0)) {
      highestTier = s.tier;
    }
    if (s.solvedAt > latestSolvedAt) {
      latestSolvedAt = s.solvedAt;
    }
  }

  const bestSec = Number.isFinite(fastestSeconds) ? fastestSeconds : 0;
  const bestHints = Number.isFinite(minHints) ? minHints : 0;
  const tierCount = solvedTiers.size;
  const duration = formatDurationNote(bestSec);
  const summaryNote =
    tierCount > 1 ? `${tierCount}/4 · ${duration}` : duration;

  return {
    date: dateStr,
    status: "solved",
    summaryNote,
    metrics: {
      solveSeconds: bestSec,
      hintsUsed: bestHints,
      medal: bestHints === 0 ? `${TIER_LABEL[highestTier]} · Flawless` : TIER_LABEL[highestTier],
    },
    updatedAt: latestSolvedAt,
  };
}

export function buildDailyProgressReports(
  solves: SolveRecord[],
  options?: { days?: number; referenceDate?: Date },
): GameProgressReport[] {
  const days = options?.days ?? 14;
  const referenceDate = options?.referenceDate ?? new Date();
  // Allow 1 day of timezone slack beyond UTC so local dates are never clipped.
  const cutoff = getCutoffDateStr(days + 1, referenceDate);

  const dates = new Set<string>();
  for (const s of solves) {
    if (
      (s.mode === "daily" || s.mode === "archive") &&
      typeof s.dateStr === "string" &&
      DATE_RE.test(s.dateStr) &&
      s.dateStr >= cutoff
    ) {
      dates.add(s.dateStr);
    }
  }

  const reports: GameProgressReport[] = [];
  for (const dateStr of Array.from(dates).sort((a, b) => b.localeCompare(a))) {
    const report = buildDayProgressReport(dateStr, solves);
    if (report) {
      reports.push(report);
    }
  }
  return reports;
}
