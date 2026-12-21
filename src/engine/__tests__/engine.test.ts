import { describe, expect, it } from "vitest";
import {
  analyzeHint,
  applyHintAction,
  computeDualEndTray,
  countSolutions,
  generatePuzzle,
  getAllPhrases,
  getDailyPuzzle,
  getInitialDailyPuzzle,
  isPuzzleSolved,
  parsePhrase,
  TIER_CONFIG,
  type PlayerState,
  type Tier,
} from "../index";

describe("initial daily puzzle", () => {
  const today = "2026-03-02";

  it("opens the requested past day's warm-up in archive mode", () => {
    expect(getInitialDailyPuzzle(today, "2026-02-28"))
      .toEqual(getDailyPuzzle("2026-02-28", "warmup", "archive"));
  });

  it.each([null, "", today, "2026-03-03", "2026-02-30", "yesterday"])(
    "opens today's daily when there is no valid past date (%s)",
    (date) => {
      expect(getInitialDailyPuzzle(today, date)).toEqual(getDailyPuzzle(today, "warmup"));
    },
  );
});

describe("Letterline Phrase Bank", () => {
  it("contains at least 150 unique curated phrases matching tier letter-count bounds", () => {
    const phrases = getAllPhrases();
    expect(phrases.length).toBeGreaterThanOrEqual(150);

    const seen = new Set<string>();
    for (const entry of phrases) {
      expect(seen.has(entry.phrase)).toBe(false);
      seen.add(entry.phrase);
      const { letters } = parsePhrase(entry.phrase);
      const cfg = TIER_CONFIG[entry.tier];
      expect(letters.length).toBeGreaterThanOrEqual(cfg.minLetters);
      expect(letters.length).toBeLessThanOrEqual(cfg.maxLetters);
    }
  });
});

describe("Letterline Generator & Uniqueness Verifier", () => {
  const tiers: Tier[] = ["warmup", "standard", "challenge", "genius"];

  it("generates 100% uniquely solvable boards across 120 puzzles (30 per tier including 7x7 Genius) under 250ms each", () => {
    for (const tier of tiers) {
      for (let i = 0; i < 30; i++) {
        const t0 = performance.now();
        const puzzle = generatePuzzle({
          seed: `test-suite:${tier}:${i}`,
          tier,
          mode: "unlimited",
        });
        const elapsed = performance.now() - t0;

        expect(elapsed).toBeLessThan(250);
        expect(puzzle.size).toBe(TIER_CONFIG[tier].gridSize);
        expect(puzzle.solutionPath.length).toBe(puzzle.letters.length);
        expect(puzzle.solutionEdges.length).toBe(puzzle.letters.length - 1);

        const solutions = countSolutions(
          {
            size: puzzle.size,
            grid: puzzle.grid,
            start: puzzle.start,
            end: puzzle.end,
            rowCounts: puzzle.rowCounts,
            colCounts: puzzle.colCounts,
            targetLetters: puzzle.letters,
          },
          2,
        );
        expect(solutions).toBe(1);

        expect(
          isPuzzleSolved(puzzle, {
            edges: puzzle.solutionEdges,
            crossed: [],
          }),
        ).toBe(true);
      }
    }
  });

  it("filters Unlimited Practice puzzles by requested category pack", () => {
    const puzzle = generatePuzzle({
      seed: "cat-filter:genius:nature",
      tier: "genius",
      mode: "unlimited",
      category: "Nature",
    });
    expect(puzzle.tier).toBe("genius");
    expect(puzzle.size).toBe(7);
    expect(puzzle.category).toBe("Nature");
  });

  it("produces deterministic Daily Puzzles for the same date and tier", () => {
    const a = getDailyPuzzle("2026-12-14", "standard");
    const b = getDailyPuzzle("2026-12-14", "standard");
    expect(a.phrase).toBe(b.phrase);
    expect(a.grid).toEqual(b.grid);
    expect(a.solutionPath).toEqual(b.solutionPath);
  });
});

describe("Dual-End Phrase Tray & 2-Step Smart Hint Engine", () => {
  it("fills slots simultaneously from START (left-to-right) and END (right-to-left)", () => {
    const puzzle = getDailyPuzzle("2026-12-14", "warmup");
    const firstEdge = puzzle.solutionEdges[0];
    const lastEdge = puzzle.solutionEdges[puzzle.solutionEdges.length - 1];

    const tray = computeDualEndTray(puzzle, [firstEdge, lastEdge]);
    expect(tray.connected).toBe(false);
    expect(tray.slots[0].letter).toBe(puzzle.letters[0]);
    expect(tray.slots[0].source).toBe("start");
    expect(tray.slots[1].letter).toBe(puzzle.letters[1]);
    expect(tray.slots[1].source).toBe("start");

    const n = puzzle.letters.length;
    expect(tray.slots[n - 1].letter).toBe(puzzle.letters[n - 1]);
    expect(tray.slots[n - 1].source).toBe("end");
    expect(tray.slots[n - 2].letter).toBe(puzzle.letters[n - 2]);
    expect(tray.slots[n - 2].source).toBe("end");
  });

  it("can solve an entire puzzle step-by-step using only 2-step hints", () => {
    const puzzle = getDailyPuzzle("2026-12-14", "standard");
    let state: PlayerState = { edges: [], crossed: [] };

    for (let step = 0; step < 60; step++) {
      const hint = analyzeHint(puzzle, state);
      if (hint.kind === "solved") break;
      expect(hint.applyAction).toBeDefined();
      state = applyHintAction(state, hint.applyAction!);
    }

    expect(isPuzzleSolved(puzzle, state)).toBe(true);
  });
});

describe("Meta stats & Stationery Stamps", () => {
  it("counts Days Played by actual solvedAt day, not archive puzzle dateStr", async () => {
    const { computeMetaStats } = await import("../../lib/meta");
    const sameDaySolves = [
      {
        puzzleId: "archive:2026-12-01:warmup",
        mode: "archive" as const,
        dateStr: "2026-12-01",
        tier: "warmup" as const,
        solveSeconds: 25,
        hintsUsed: 0,
        solvedAt: "2026-12-15T15:00:00.000Z",
      },
      {
        puzzleId: "archive:2026-12-02:standard",
        mode: "archive" as const,
        dateStr: "2026-12-02",
        tier: "standard" as const,
        solveSeconds: 45,
        hintsUsed: 0,
        solvedAt: "2026-12-15T15:10:00.000Z",
      },
      {
        puzzleId: "archive:2026-12-03:challenge",
        mode: "archive" as const,
        dateStr: "2026-12-03",
        tier: "challenge" as const,
        solveSeconds: 90,
        hintsUsed: 0,
        solvedAt: "2026-12-15T15:25:00.000Z",
      },
    ];

    const statsSameDay = computeMetaStats(sameDaySolves, "2026-12-15");
    expect(statsSameDay.activeDays).toBe(1);
    expect(statsSameDay.milestones.length).toBe(31);
    // No day-based stamp should require more than 30 days
    for (const m of statsSameDay.milestones) {
      if (m.subtitle.includes("different days")) {
        expect(m.target).toBeLessThanOrEqual(30);
      }
    }
    expect(statsSameDay.milestones.find((m) => m.id === "speed-warmup")?.unlocked).toBe(true);
    expect(statsSameDay.milestones.find((m) => m.id === "speed-standard")?.unlocked).toBe(true);
    expect(statsSameDay.milestones.find((m) => m.id === "speed-challenge")?.unlocked).toBe(true);
    expect(statsSameDay.milestones.find((m) => m.id === "archive-explorer")?.unlocked).toBe(true);
    expect(statsSameDay.milestones.find((m) => m.id === "flawless-challenge")?.unlocked).toBe(true);
    expect(statsSameDay.milestones.find((m) => m.id === "full-week")?.unlocked).toBe(false);
    expect(statsSameDay.milestones.find((m) => m.id === "one-month")?.unlocked).toBe(false);

    // Solving on 7 distinct calendar days unlocks Weekly Column
    const weekSolves = Array.from({ length: 7 }, (_, i) => ({
      puzzleId: `daily:2026-12-${String(i + 1).padStart(2, "0")}:warmup`,
      mode: "daily" as const,
      dateStr: `2026-12-${String(i + 1).padStart(2, "0")}`,
      tier: "warmup" as const,
      solveSeconds: 40,
      hintsUsed: 0,
      solvedAt: `2026-12-${String(i + 1).padStart(2, "0")}T16:00:00.000Z`,
    }));

    const statsWeek = computeMetaStats(weekSolves, "2026-12-15");
    expect(statsWeek.activeDays).toBe(7);
    expect(statsWeek.milestones.find((m) => m.id === "three-days")?.unlocked).toBe(true);
    expect(statsWeek.milestones.find((m) => m.id === "full-week")?.unlocked).toBe(true);
    expect(statsWeek.milestones.find((m) => m.id === "two-weeks")?.unlocked).toBe(false);
  });

  it("computes PWA install prompt target at 10 solves or +10 more for 10+ players", async () => {
    const { computeInstallPromptTarget } = await import("../../lib/pwa");
    expect(computeInstallPromptTarget(0, null)).toBe(10);
    expect(computeInstallPromptTarget(9, null)).toBe(10);
    expect(computeInstallPromptTarget(10, null)).toBe(20);
    expect(computeInstallPromptTarget(27, null)).toBe(37);
    expect(computeInstallPromptTarget(15, 20)).toBe(20);
  });

  it("tracks phrase collection progress by difficulty tier and phrase category", async () => {
    const { getPhraseCollectionProgress } = await import("../../lib/meta");
    const puzzle = getDailyPuzzle("2026-12-17", "warmup", "daily");

    const before = getPhraseCollectionProgress([], puzzle.tier, puzzle.category);
    expect(before.tierUnlocked).toBe(0);
    expect(before.tierTotal).toBeGreaterThan(0);
    expect(before.categoryUnlocked).toBe(0);
    expect(before.categoryTotal).toBeGreaterThan(0);

    const after = getPhraseCollectionProgress(
      [
        {
          puzzleId: puzzle.id,
          mode: "daily",
          dateStr: "2026-12-17",
          tier: puzzle.tier,
          phrase: puzzle.phrase,
          solveSeconds: 22,
          hintsUsed: 0,
          solvedAt: "2026-12-17T12:00:00.000Z",
        },
      ],
      puzzle.tier,
      puzzle.category,
    );
    expect(after.tierUnlocked).toBe(1);
    expect(after.tierTotal).toBe(before.tierTotal);
    expect(after.categoryUnlocked).toBe(1);
    expect(after.categoryTotal).toBe(before.categoryTotal);
  });

  it("activates Holiday Event only from Dec 1 to Dec 31 every year", async () => {
    const {
      isHolidayEventActive,
      getHolidayDaysRemaining,
      getHolidayEventYear,
      getHolidayPuzzle,
      getHolidayPuzzleId,
      HOLIDAY_PHRASES,
    } = await import("../holiday");

    expect(isHolidayEventActive("2026-11-30")).toBe(false);
    expect(isHolidayEventActive("2026-12-01")).toBe(true);
    expect(isHolidayEventActive("2026-12-17")).toBe(true);
    expect(isHolidayEventActive("2026-12-31")).toBe(true);
    expect(isHolidayEventActive("2027-01-01")).toBe(false);
    expect(isHolidayEventActive("2028-12-15")).toBe(true);
    expect(isHolidayEventActive("invalid")).toBe(false);

    expect(getHolidayDaysRemaining("2026-12-01")).toBe(31);
    expect(getHolidayDaysRemaining("2026-12-25")).toBe(7);
    expect(getHolidayDaysRemaining("2026-12-31")).toBe(1);
    expect(getHolidayDaysRemaining("2026-11-30")).toBe(0);
    expect(getHolidayEventYear("2027-12-10")).toBe(2027);

    // Every holiday phrase must generate a deterministic, uniquely solvable puzzle
    expect(HOLIDAY_PHRASES.length).toBe(24);
    for (const entry of HOLIDAY_PHRASES) {
      const p1 = getHolidayPuzzle(2026, entry.index);
      const p2 = getHolidayPuzzle(2026, entry.index);
      expect(p1.id).toBe(getHolidayPuzzleId(2026, entry.index));
      expect(p1.mode).toBe("holiday");
      expect(p1.phrase).toBe(entry.phrase);
      expect(p1.holidayYear).toBe(2026);
      expect(p1.holidayIndex).toBe(entry.index);
      expect(p1.letters).toEqual(p2.letters);
      expect(p1.solutionPath).toEqual(p2.solutionPath);
      expect(
        countSolutions(
          {
            size: p1.size,
            grid: p1.grid,
            start: p1.start,
            end: p1.end,
            rowCounts: p1.rowCounts,
            colCounts: p1.colCounts,
            targetLetters: p1.letters,
          },
          2,
        ),
      ).toBe(1);
    }
  });
});
