import type { SolveRecord } from "@/lib/letterline-db";
import type { Puzzle, Tier } from "@/engine/types";
import { coordKey } from "@/engine/graph";
import { getDailyPuzzle } from "@/engine/generator";

export interface Milestone {
  id: string;
  title: string;
  subtitle: string;
  stampIcon: string;
  target: number;
  current: number;
  unlocked: boolean;
}

export interface MetaStats {
  totalSolved: number;
  flawlessSolved: number;
  activeDays: number; // Cumulative check-in days (never resets on missed days!)
  dailySolvedToday: Record<Tier, boolean>;
  byTier: Record<
    Tier,
    {
      solved: number;
      bestSeconds: number | null;
      avgSeconds: number | null;
      flawless: number;
    }
  >;
  rankTitle: string;
  nextMilestone: Milestone | null;
  milestones: Milestone[];
}

export function computeMetaStats(
  solves: SolveRecord[],
  todayDateStr: string,
): MetaStats {
  const uniqueDates = new Set<string>();
  const byTier: MetaStats["byTier"] = {
    warmup: { solved: 0, bestSeconds: null, avgSeconds: null, flawless: 0 },
    standard: { solved: 0, bestSeconds: null, avgSeconds: null, flawless: 0 },
    challenge: { solved: 0, bestSeconds: null, avgSeconds: null, flawless: 0 },
    genius: { solved: 0, bestSeconds: null, avgSeconds: null, flawless: 0 },
  };
  const totalSecondsByTier: Record<Tier, number> = {
    warmup: 0,
    standard: 0,
    challenge: 0,
    genius: 0,
  };
  const dailySolvedToday: Record<Tier, boolean> = {
    warmup: false,
    standard: false,
    challenge: false,
    genius: false,
  };

  let flawlessSolved = 0;

  for (const s of solves) {
    const t = byTier[s.tier];
    if (!t) continue;
    t.solved++;
    totalSecondsByTier[s.tier] += Math.max(0, s.solveSeconds);
    if (s.hintsUsed === 0) {
      t.flawless++;
      flawlessSolved++;
    }
    if (t.bestSeconds === null || s.solveSeconds < t.bestSeconds) {
      t.bestSeconds = s.solveSeconds;
    }
    const dayKey = s.dateStr ?? s.solvedAt.slice(0, 10);
    if (dayKey) uniqueDates.add(dayKey);

    if (s.dateStr === todayDateStr && (s.mode === "daily" || s.mode === "archive")) {
      dailySolvedToday[s.tier] = true;
    }
  }

  for (const tier of ["warmup", "standard", "challenge", "genius"] as const) {
    const t = byTier[tier];
    if (t.solved > 0) {
      t.avgSeconds = Math.round(totalSecondsByTier[tier] / t.solved);
    }
  }

  const totalSolved = solves.length;
  const activeDays = uniqueDates.size;

  const milestones: Milestone[] = [
    {
      id: "first-ink",
      title: "First Ink",
      subtitle: "Solve your first Letterline",
      stampIcon: "✦",
      target: 1,
      current: Math.min(totalSolved, 1),
      unlocked: totalSolved >= 1,
    },
    {
      id: "clean-deduction",
      title: "Pure Deduction",
      subtitle: "Solve 3 puzzles without hints",
      stampIcon: "◇",
      target: 3,
      current: Math.min(flawlessSolved, 3),
      unlocked: flawlessSolved >= 3,
    },
    {
      id: "daily-trio",
      title: "Full Folio",
      subtitle: "Solve all 3 tiers on one day",
      stampIcon: "❖",
      target: 3,
      current:
        (dailySolvedToday.warmup ? 1 : 0) +
        (dailySolvedToday.standard ? 1 : 0) +
        (dailySolvedToday.challenge ? 1 : 0),
      unlocked:
        dailySolvedToday.warmup &&
        dailySolvedToday.standard &&
        dailySolvedToday.challenge,
    },
    {
      id: "five-solves",
      title: "Paper Trail",
      subtitle: "Complete 5 total puzzles",
      stampIcon: "✎",
      target: 5,
      current: Math.min(totalSolved, 5),
      unlocked: totalSolved >= 5,
    },
    {
      id: "challenge-master",
      title: "6×6 Cartographer",
      subtitle: "Solve 3 Challenge (6×6) boards",
      stampIcon: "⚑",
      target: 3,
      current: Math.min(byTier.challenge.solved, 3),
      unlocked: byTier.challenge.solved >= 3,
    },
    {
      id: "genius-solver",
      title: "7×7 Genius",
      subtitle: "Solve a 7×7 Genius board",
      stampIcon: "♛",
      target: 1,
      current: Math.min(byTier.genius.solved, 1),
      unlocked: byTier.genius.solved >= 1,
    },
    {
      id: "habit-builder",
      title: "Morning Edition",
      subtitle: "Play on 5 cumulative days",
      stampIcon: "☀",
      target: 5,
      current: Math.min(activeDays, 5),
      unlocked: activeDays >= 5,
    },
    {
      id: "twenty-solves",
      title: "Master Typesetter",
      subtitle: "Complete 20 total puzzles",
      stampIcon: "★",
      target: 20,
      current: Math.min(totalSolved, 20),
      unlocked: totalSolved >= 20,
    },
  ];

  // Pick single closest upcoming milestone (highest % progress among locked)
  const locked = milestones.filter((m) => !m.unlocked);
  locked.sort((a, b) => b.current / b.target - a.current / a.target);
  const nextMilestone = locked[0] ?? null;

  let rankTitle = "Apprentice";
  if (totalSolved >= 30) rankTitle = "Grand Editor";
  else if (totalSolved >= 15) rankTitle = "Master Typesetter";
  else if (totalSolved >= 7) rankTitle = "Senior Deductor";
  else if (totalSolved >= 3) rankTitle = "Pathfinder";
  else if (totalSolved >= 1) rankTitle = "Ink Novice";

  return {
    totalSolved,
    flawlessSolved,
    activeDays,
    dailySolvedToday,
    byTier,
    rankTitle,
    nextMilestone,
    milestones,
  };
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

/**
 * Generates a spoiler-free emoji share card showing the path silhouette without revealing letters.
 */
export function buildShareCard(
  puzzle: Puzzle,
  solveSeconds: number,
  hintsUsed: number,
): string {
  const pathSet = new Set(puzzle.solutionPath.map(coordKey));
  const startK = coordKey(puzzle.start);
  const endK = coordKey(puzzle.end);

  const tierLabel =
    puzzle.tier === "warmup"
      ? "Warm-Up 4×4"
      : puzzle.tier === "standard"
        ? "Standard 5×5"
        : puzzle.tier === "challenge"
          ? "Challenge 6×6"
          : "Genius 7×7";

  const header =
    puzzle.mode === "unlimited"
      ? `Letterline · ${tierLabel} (Practice)`
      : `Letterline ${puzzle.dateStr ?? ""} · ${tierLabel}`;

  const gridLines: string[] = [];
  for (let r = 0; r < puzzle.size; r++) {
    let rowStr = "";
    for (let c = 0; c < puzzle.size; c++) {
      const k = `${r},${c}`;
      if (k === startK) rowStr += "🟩";
      else if (k === endK) rowStr += "🟧";
      else if (pathSet.has(k)) rowStr += "🟦";
      else rowStr += "⬜";
    }
    gridLines.push(rowStr);
  }

  const hintText = hintsUsed === 0 ? "No hints ✦" : `${hintsUsed} hint${hintsUsed > 1 ? "s" : ""}`;
  return `${header}\n⏱ ${formatDuration(solveSeconds)} · ${hintText}\n\n${gridLines.join("\n")}`;
}

/**
 * Computes the set of unlocked idioms from solve records (also resolving legacy
 * daily/archive solves that predate explicit phrase storage).
 */
export function getUnlockedPhrases(solves: SolveRecord[]): Set<string> {
  const unlocked = new Set<string>();
  for (const s of solves) {
    if (s.phrase) {
      unlocked.add(s.phrase);
      continue;
    }
    if ((s.mode === "daily" || s.mode === "archive") && s.dateStr) {
      try {
        const p = getDailyPuzzle(s.dateStr, s.tier, s.mode);
        unlocked.add(p.phrase);
      } catch {
        // Ignore unrecognized legacy date/tier combinations
      }
    }
  }
  return unlocked;
}
