import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TIER_ORDER } from "../../../engine/types";
import type { GameProgressReport } from "../../../lib/hub-progress";
import { GET, POST } from "./route";

const { sql } = vi.hoisted(() => ({ sql: vi.fn() }));

vi.mock("@/lib/db", () => ({ getSql: () => sql }));

let storedReports: GameProgressReport[];

beforeEach(() => {
  storedReports = [];
  sql.mockReset();
  sql.mockImplementation(async (strings: TemplateStringsArray, ...values: string[]) => {
    if (strings[0].includes("INSERT INTO hub_transfer_codes")) {
      storedReports = JSON.parse(values[1]);
      return [{ code: values[0] }];
    }
    if (strings.some((part) => part.includes("RETURNING reports_json"))) {
      return [{ reports_json: storedReports }];
    }
    return [];
  });
});

const transferUrl = "https://inkplot.example/api/hub-transfer";

function exportReports(reports: unknown[]) {
  return POST(new NextRequest(transferUrl, {
    method: "POST",
    body: JSON.stringify({ reports }),
  }));
}

function report(date: string, puzzleId?: string): GameProgressReport {
  return { date, puzzleId, status: "solved", updatedAt: "2026-06-10T10:00:00.000Z" };
}

function dailyReports(days: number) {
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10);
    return TIER_ORDER.map((tier) => report(date, tier));
  }).flat();
}

describe("/api/hub-transfer", () => {
  it("preserves sanitized puzzle IDs when claiming and leaves legacy reports without one", async () => {
    const date = "2026-06-10";
    const longId = "x".repeat(64);
    const exported = await exportReports([
      report(date, " warmup "),
      report(date),
      report(date, "   "),
      report(date, ` ${longId}extra `),
    ]);
    expect(exported.status).toBe(200);
    const { code, count } = await exported.json();
    expect(count).toBe(4);

    const claimed = await GET(new NextRequest(`${transferUrl}?code=${code}`));
    expect(claimed.status).toBe(200);
    const { reports } = await claimed.json();
    expect(reports).toStrictEqual([
      report(date, "warmup"),
      { date, status: "solved", updatedAt: "2026-06-10T10:00:00.000Z" },
      { date, status: "solved", updatedAt: "2026-06-10T10:00:00.000Z" },
      report(date, longId),
    ]);
  });

  it("exports all four tiers for each of 60 days", async () => {
    const reports = dailyReports(60);
    const response = await exportReports(reports);
    expect(response.status).toBe(200);
    expect((await response.json()).count).toBe(240);
    expect(storedReports).toEqual(reports);
  });

  it("drops only the oldest dates even when submissions are not newest first", async () => {
    const reports = dailyReports(62);
    const response = await exportReports(reports);
    expect(response.status).toBe(200);
    expect((await response.json()).count).toBe(240);
    expect(storedReports).toEqual(reports.slice(8));
  });

  it("rejects an export with no valid reports", async () => {
    const response = await exportReports([null, report("invalid", "warmup")]);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false, reason: "empty_reports" });
    expect(sql).not.toHaveBeenCalled();
  });

  it("rejects oversized report arrays rather than silently discarding newer reports", async () => {
    const response = await exportReports(dailyReports(257));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ ok: false, reason: "too_many_reports" });
    expect(sql).not.toHaveBeenCalled();
  });
});
