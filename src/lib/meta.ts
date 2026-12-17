import type { SolveRecord } from "./letterline-db";
import type { Puzzle, Tier } from "../engine/types";
import { coordKey } from "../engine/graph";
import { getAllPhrases, getDailyPuzzle } from "../engine/generator";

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
  const solvesByPlayedDay = new Map<string, number>();
  const modesSolved = new Set<SolveRecord["mode"]>();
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
  let archiveSolved = 0;
  let practiceSolved = 0;
  let hasFastWarmup = false;
  let hasFastStandard = false;
  let hasFastChallenge = false;
  let hasFastGenius = false;

  for (const s of solves) {
    const t = byTier[s.tier];
    if (!t) continue;
    t.solved++;
    modesSolved.add(s.mode);
    if (s.mode === "archive") archiveSolved++;
    if (s.mode === "unlimited") practiceSolved++;
    totalSecondsByTier[s.tier] += Math.max(0, s.solveSeconds);
    if (s.hintsUsed === 0) {
      t.flawless++;
      flawlessSolved++;
    }
    if (t.bestSeconds === null || s.solveSeconds < t.bestSeconds) {
      t.bestSeconds = s.solveSeconds;
    }
    if (s.solveSeconds > 0) {
      if (s.tier === "warmup" && s.solveSeconds <= 30) hasFastWarmup = true;
      if (s.tier === "standard" && s.solveSeconds <= 60) hasFastStandard = true;
      if (s.tier === "challenge" && s.solveSeconds <= 120) hasFastChallenge = true;
      if (s.tier === "genius" && s.solveSeconds <= 240) hasFastGenius = true;
    }

    // Count Days Played based strictly on when the user actually solved the puzzle,
    // NOT the puzzle's archive/daily dateStr.
    const playedDayKey = toLocalDayKey(s.solvedAt);
    if (playedDayKey) {
      uniquePlayedDays.add(playedDayKey);
      solvesByPlayedDay.set(
        playedDayKey,
        (solvesByPlayedDay.get(playedDayKey) ?? 0) + 1,
      );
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
  const uniquePhrasesCount = getUnlockedPhrases(solves).size;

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

  let maxSolvesInOneDay = 0;
  for (const count of solvesByPlayedDay.values()) {
    if (count > maxSolvesInOneDay) maxSolvesInOneDay = count;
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

    // Days Played (up to 30 days)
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

    // Single-Day Session & Mode Challenges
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
      id: "session-five",
      title: "Busy Press",
      subtitle: "Solve 5 puzzles in one day",
      stampIcon: "❖",
      target: 5,
      current: Math.min(maxSolvesInOneDay, 5),
      unlocked: maxSolvesInOneDay >= 5,
    },
    {
      id: "session-ten",
      title: "Ink Marathon",
      subtitle: "Solve 10 puzzles in one day",
      stampIcon: "✹",
      target: 10,
      current: Math.min(maxSolvesInOneDay, 10),
      unlocked: maxSolvesInOneDay >= 10,
    },
    {
      id: "archive-explorer",
      title: "Time Traveler",
      subtitle: "Solve 3 Archive puzzles",
      stampIcon: "◷",
      target: 3,
      current: Math.min(archiveSolved, 3),
      unlocked: archiveSolved >= 3,
    },
    {
      id: "practice-regular",
      title: "Freehand",
      subtitle: "Solve 5 Practice puzzles",
      stampIcon: "✎",
      target: 5,
      current: Math.min(practiceSolved, 5),
      unlocked: practiceSolved >= 5,
    },
    {
      id: "all-modes",
      title: "Triple Threat",
      subtitle: "Solve Daily, Archive & Practice",
      stampIcon: "❂",
      target: 3,
      current: modesSolved.size,
      unlocked: modesSolved.size >= 3,
    },

    // Speed Challenges
    {
      id: "speed-warmup",
      title: "Swift Nib",
      subtitle: "Solve a 4×4 board in 30s or less",
      stampIcon: "⚡",
      target: 1,
      current: hasFastWarmup ? 1 : 0,
      unlocked: hasFastWarmup,
    },
    {
      id: "speed-standard",
      title: "Brisk Ink",
      subtitle: "Solve a 5×5 board in 60s or less",
      stampIcon: "☄",
      target: 1,
      current: hasFastStandard ? 1 : 0,
      unlocked: hasFastStandard,
    },
    {
      id: "speed-challenge",
      title: "Rapid Draft",
      subtitle: "Solve a 6×6 board in 2:00 or less",
      stampIcon: "✵",
      target: 1,
      current: hasFastChallenge ? 1 : 0,
      unlocked: hasFastChallenge,
    },
    {
      id: "speed-genius",
      title: "Lightning Mind",
      subtitle: "Solve a 7×7 Genius in 4:00 or less",
      stampIcon: "✧",
      target: 1,
      current: hasFastGenius ? 1 : 0,
      unlocked: hasFastGenius,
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
      id: "flawless-challenge",
      title: "Clean 6×6",
      subtitle: "Solve a 6×6 Challenge without hints",
      stampIcon: "◈",
      target: 1,
      current: Math.min(byTier.challenge.flawless, 1),
      unlocked: byTier.challenge.flawless >= 1,
    },
    {
      id: "flawless-genius",
      title: "Pure Genius",
      subtitle: "Solve a 7×7 Genius without hints",
      stampIcon: "♔",
      target: 1,
      current: Math.min(byTier.genius.flawless, 1),
      unlocked: byTier.genius.flawless >= 1,
    },

    // Tier Mastery & Phrasebook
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
      id: "genius-solver",
      title: "7×7 Genius",
      subtitle: "Solve a 7×7 Genius board",
      stampIcon: "♛",
      target: 1,
      current: Math.min(byTier.genius.solved, 1),
      unlocked: byTier.genius.solved >= 1,
    },
    {
      id: "genius-five",
      title: "7×7 Virtuoso",
      subtitle: "Solve 5 Genius (7×7) boards",
      stampIcon: "⚜",
      target: 5,
      current: Math.min(byTier.genius.solved, 5),
      unlocked: byTier.genius.solved >= 5,
    },
    {
      id: "phrase-collector-15",
      title: "Idiom Collector",
      subtitle: "Unlock 15 unique phrases",
      stampIcon: "❀",
      target: 15,
      current: Math.min(uniquePhrasesCount, 15),
      unlocked: uniquePhrasesCount >= 15,
    },
    {
      id: "phrase-collector-40",
      title: "Lexicon Keeper",
      subtitle: "Unlock 40 unique phrases",
      stampIcon: "❧",
      target: 40,
      current: Math.min(uniquePhrasesCount, 40),
      unlocked: uniquePhrasesCount >= 40,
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
    puzzle.mode === "holiday"
      ? `Letterline Holiday Event · ${tierLabel}`
      : puzzle.mode === "unlimited"
        ? `Letterline · ${tierLabel} (Practice)`
        : `Letterline ${puzzle.dateStr ?? ""} · ${tierLabel}`;

  const gridLines: string[] = [];
  for (let r = 0; r < puzzle.size; r++) {
    let rowStr = "";
    for (let c = 0; c < puzzle.size; c++) {
      const k = `${r},${c}`;
      if (k === startK) rowStr += "🟩";
      else if (k === endK) rowStr += puzzle.mode === "holiday" ? "🟥" : "🟧";
      else if (pathSet.has(k)) rowStr += puzzle.mode === "holiday" ? "🎄" : "🟦";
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

export interface PhraseCollectionProgress {
  tierUnlocked: number;
  tierTotal: number;
  categoryUnlocked: number;
  categoryTotal: number;
}

/**
 * Returns how many unique phrases the player has discovered out of the total
 * for the given puzzle difficulty tier and phrase category.
 */
export function getPhraseCollectionProgress(
  solves: SolveRecord[],
  tier: Tier,
  category: string,
): PhraseCollectionProgress {
  const unlocked = getUnlockedPhrases(solves);
  const allPhrases = getAllPhrases();
  let tierUnlocked = 0;
  let tierTotal = 0;
  let categoryUnlocked = 0;
  let categoryTotal = 0;

  for (const entry of allPhrases) {
    const isUnlocked = unlocked.has(entry.phrase);
    if (entry.tier === tier) {
      tierTotal++;
      if (isUnlocked) tierUnlocked++;
    }
    if (entry.category === category) {
      categoryTotal++;
      if (isUnlocked) categoryUnlocked++;
    }
  }

  return {
    tierUnlocked,
    tierTotal,
    categoryUnlocked,
    categoryTotal,
  };
}
