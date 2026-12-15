import { describe, expect, it } from "vitest";
import {
  analyzeHint,
  applyHintAction,
  computeDualEndTray,
  countSolutions,
  generatePuzzle,
  getAllPhrases,
  getDailyPuzzle,
  isPuzzleSolved,
  parsePhrase,
  TIER_CONFIG,
  type PlayerState,
  type Tier,
} from "../index";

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
