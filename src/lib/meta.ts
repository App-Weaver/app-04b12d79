import type { SolveRecord } from "./letterline-db";
import type { Puzzle, Tier } from "../engine/types";
import { coordKey } from "../engine/graph";
import { getDailyPuzzle } from "../engine/generator";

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

function toLocalDayKey(isoTimestamp: string): string | null {
  if (!isoTimestamp) return null;
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) {
    const fallback = isoTimestamp.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(fallback) ? fallback : null;
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function computeMetaStats(
  solves: SolveRecord[],
  todayDateStr: string,
): MetaStats {
  const uniquePlayedDays = new Set<string>();
  const tiersByPlayedDay = new Map<string, Set<Tier>>();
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
  let hasFastWarmup = false;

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
    if (s.tier === "warmup" && s.solveSeconds > 0 && s.solveSeconds <= 30) {
      hasFastWarmup = true;
    }

    // Count Days Played based strictly on when the user actually solved the puzzle,
    // NOT the puzzle's archive/daily dateStr.
    const playedDayKey = toLocalDayKey(s.solvedAt);
    if (playedDayKey) {
      uniquePlayedDays.add(playedDayKey);
      let dayTiers = tiersByPlayedDay.get(playedDayKey);
      if (!dayTiers) {
        dayTiers = new Set<Tier>();
        tiersByPlayedDay.set(playedDayKey, dayTiers);
      }
      dayTiers.add(s.tier);
    }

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
  const activeDays = uniquePlayedDays.size;

  let maxTrioInOneDay = 0;
  let maxAllTiersInOneDay = 0;
  for (const tiers of tiersByPlayedDay.values()) {
    const trioCount =
      (tiers.has("warmup") ? 1 : 0) +
      (tiers.has("standard") ? 1 : 0) +
      (tiers.has("challenge") ? 1 : 0);
    if (trioCount > maxTrioInOneDay) maxTrioInOneDay = trioCount;
    if (tiers.size > maxAllTiersInOneDay) maxAllTiersInOneDay = tiers.size;
  }

  const milestones: Milestone[] = [
    // Getting Started & Volume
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
      id: "five-solves",
      title: "Paper Trail",
      subtitle: "Complete 5 total puzzles",
      stampIcon: "✎",
      target: 5,
      current: Math.min(totalSolved, 5),
      unlocked: totalSolved >= 5,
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
    {
      id: "fifty-solves",
      title: "Press Veteran",
      subtitle: "Complete 50 total puzzles",
      stampIcon: "✒",
      target: 50,
      current: Math.min(totalSolved, 50),
      unlocked: totalSolved >= 50,
    },
    {
      id: "hundred-solves",
      title: "Century Press",
      subtitle: "Complete 100 total puzzles",
      stampIcon: "◎",
      target: 100,
      current: Math.min(totalSolved, 100),
      unlocked: totalSolved >= 100,
    },
    {
      id: "two-fifty-solves",
      title: "Archivist Laureate",
      subtitle: "Complete 250 total puzzles",
      stampIcon: "⚜",
      target: 250,
      current: Math.min(totalSolved, 250),
      unlocked: totalSolved >= 250,
    },

    // Days Played (Multi-day, Week, Fortnight, Month, Season, Year)
    {
      id: "three-days",
      title: "Three-Day Press",
      subtitle: "Play on 3 different days",
      stampIcon: "☀",
      target: 3,
      current: Math.min(activeDays, 3),
      unlocked: activeDays >= 3,
    },
    {
      id: "habit-builder",
      title: "Morning Edition",
      subtitle: "Play on 5 different days",
      stampIcon: "☼",
      target: 5,
      current: Math.min(activeDays, 5),
      unlocked: activeDays >= 5,
    },
    {
      id: "full-week",
      title: "Weekly Column",
      subtitle: "Play on 7 different days",
      stampIcon: "◷",
      target: 7,
      current: Math.min(activeDays, 7),
      unlocked: activeDays >= 7,
    },
    {
      id: "two-weeks",
      title: "Fortnight Folio",
      subtitle: "Play on 14 different days",
      stampIcon: "◫",
      target: 14,
      current: Math.min(activeDays, 14),
      unlocked: activeDays >= 14,
    },
    {
      id: "one-month",
      title: "Monthly Almanac",
      subtitle: "Play on 30 different days",
      stampIcon: "☾",
      target: 30,
      current: Math.min(activeDays, 30),
      unlocked: activeDays >= 30,
    },
    {
      id: "two-months",
      title: "Seasoned Reader",
      subtitle: "Play on 60 different days",
      stampIcon: "❀",
      target: 60,
      current: Math.min(activeDays, 60),
      unlocked: activeDays >= 60,
    },
    {
      id: "quarter-year",
      title: "Quarterly Review",
      subtitle: "Play on 90 different days",
      stampIcon: "❖",
      target: 90,
      current: Math.min(activeDays, 90),
      unlocked: activeDays >= 90,
    },
    {
      id: "hundred-days",
      title: "Centurion Ink",
      subtitle: "Play on 100 different days",
      stampIcon: "◈",
      target: 100,
      current: Math.min(activeDays, 100),
      unlocked: activeDays >= 100,
    },
    {
      id: "half-year",
      title: "Six-Month Chronicle",
      subtitle: "Play on 180 different days",
      stampIcon: "❂",
      target: 180,
      current: Math.min(activeDays, 180),
      unlocked: activeDays >= 180,
    },
    {
      id: "full-year",
      title: "Annual Anthology",
      subtitle: "Play on 365 different days",
      stampIcon: "✹",
      target: 365,
      current: Math.min(activeDays, 365),
      unlocked: activeDays >= 365,
    },

    // Pure Deduction (No Hints)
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
      id: "sharp-eye",
      title: "Razor Logic",
      subtitle: "Solve 15 puzzles without hints",
      stampIcon: "◆",
      target: 15,
      current: Math.min(flawlessSolved, 15),
      unlocked: flawlessSolved >= 15,
    },
    {
      id: "flawless-fifty",
      title: "Unassisted Sage",
      subtitle: "Solve 50 puzzles without hints",
      stampIcon: "✧",
      target: 50,
      current: Math.min(flawlessSolved, 50),
      unlocked: flawlessSolved >= 50,
    },

    // Daily & Tier Mastery
    {
      id: "daily-trio",
      title: "Full Folio",
      subtitle: "Solve 4×4, 5×5 & 6×6 in one day",
      stampIcon: "⊞",
      target: 3,
      current: Math.min(maxTrioInOneDay, 3),
      unlocked: maxTrioInOneDay >= 3,
    },
    {
      id: "daily-sweep",
      title: "Grand Sweep",
      subtitle: "Solve all 4 tiers in one day",
      stampIcon: "✦",
      target: 4,
      current: Math.min(maxAllTiersInOneDay, 4),
      unlocked: maxAllTiersInOneDay >= 4,
    },
    {
      id: "standard-ten",
      title: "5×5 Navigator",
      subtitle: "Solve 10 Standard (5×5) boards",
      stampIcon: "⌖",
      target: 10,
      current: Math.min(byTier.standard.solved, 10),
      unlocked: byTier.standard.solved >= 10,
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
      id: "challenge-twenty",
      title: "6×6 Architect",
      subtitle: "Solve 20 Challenge (6×6) boards",
      stampIcon: "⛨",
      target: 20,
      current: Math.min(byTier.challenge.solved, 20),
      unlocked: byTier.challenge.solved >= 20,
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
      id: "genius-ten",
      title: "7×7 Virtuoso",
      subtitle: "Solve 10 Genius (7×7) boards",
      stampIcon: "♔",
      target: 10,
      current: Math.min(byTier.genius.solved, 10),
      unlocked: byTier.genius.solved >= 10,
    },
    {
      id: "speed-warmup",
      title: "Swift Nib",
      subtitle: "Solve a 4×4 board in 30s or less",
      stampIcon: "⚡",
      target: 1,
      current: hasFastWarmup ? 1 : 0,
      unlocked: hasFastWarmup,
    },
  ];

  // Pick single closest upcoming milestone (highest % progress among locked)
  const locked = milestones.filter((m) => !m.unlocked);
  locked.sort((a, b) => b.current / b.target - a.current / a.target);
  const nextMilestone = locked[0] ?? null;

  let rankTitle = "Apprentice";
  if (totalSolved >= 250) rankTitle = "Archivist Laureate";
  else if (totalSolved >= 100) rankTitle = "Chief Columnist";
  else if (totalSolved >= 50) rankTitle = "Managing Editor";
  else if (totalSolved >= 30) rankTitle = "Grand Editor";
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
