import { describe, expect, it } from "vitest";
import type { SolveRecord } from "./letterline-db";
import { buildDailyProgressReports, buildDayProgressReports } from "./hub-progress";

function solve(overrides: Partial<SolveRecord> = {}): SolveRecord {
  return {
    puzzleId: "daily:2026-06-10:warmup",
    mode: "daily",
    dateStr: "2026-06-10",
    tier: "warmup",
    solveSeconds: 40,
    hintsUsed: 2,
    solvedAt: "2026-06-10T10:00:00.000Z",
    ...overrides,
  };
}

describe("buildDayProgressReports", () => {
  it("reports each solved tier in order with its own best metrics and latest timestamp", () => {
    const reports = buildDayProgressReports("2026-06-10", [
      solve({ tier: "challenge", solveSeconds: 65, hintsUsed: 0 }),
      solve({ tier: "genius", solveSeconds: 85, hintsUsed: 1 }),
      solve(),
      solve({ tier: "standard", solveSeconds: 50, hintsUsed: 1 }),
      solve({ mode: "archive", solveSeconds: 30, hintsUsed: 3 }),
      solve({ solveSeconds: 45, hintsUsed: 1, solvedAt: "2026-06-11T11:00:00.000Z" }),
    ]);

    expect(reports.map((report) => report.puzzleId)).toEqual([
      "warmup", "standard", "challenge", "genius",
    ]);
    expect(reports[0]).toEqual({
      date: "2026-06-10",
      puzzleId: "warmup",
      status: "solved",
      summaryNote: "30s",
      metrics: { solveSeconds: 30, hintsUsed: 1, medal: "Warmup" },
      updatedAt: "2026-06-11T11:00:00.000Z",
    });
    expect(reports[2]).toMatchObject({
      summaryNote: "1m 05s",
      metrics: { solveSeconds: 65, hintsUsed: 0, medal: "Challenge · Flawless" },
      updatedAt: "2026-06-10T10:00:00.000Z",
    });
  });

  it("returns no reports for an invalid date or a day with no eligible solves", () => {
    expect(buildDayProgressReports("invalid", [solve({ dateStr: "invalid" })])).toEqual([]);
    expect(buildDayProgressReports("2026-06-10", [
      solve({ dateStr: "2026-06-09" }),
      solve({ mode: "unlimited" }),
      solve({ mode: "holiday" }),
    ])).toEqual([]);
  });
});

describe("buildDailyProgressReports", () => {
  const referenceDate = new Date("2026-06-10T12:00:00.000Z");

  it("orders dates newest first and retains the existing one-day timezone slack", () => {
    const reports = buildDailyProgressReports([
      solve({ dateStr: "2026-06-07" }),
      solve({ dateStr: "2026-06-08", mode: "archive", tier: "genius" }),
      solve({ dateStr: "2026-06-10", tier: "challenge" }),
      solve(),
      solve({ dateStr: "invalid" }),
      solve({ dateStr: null }),
    ], { days: 2, referenceDate });

    expect(reports.map(({ date, puzzleId }) => [date, puzzleId])).toEqual([
      ["2026-06-10", "warmup"],
      ["2026-06-10", "challenge"],
      ["2026-06-08", "genius"],
    ]);
  });

  it("returns no reports when there are no solves", () => {
    expect(buildDailyProgressReports([], { referenceDate })).toEqual([]);
  });
});
