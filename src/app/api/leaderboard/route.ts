import { NextResponse } from "next/server";
import type { Tier } from "@/engine/types";
import { getServerSession } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import {
  getDailyLeaderboard,
  getLeaderboard,
  upsertDailyLeaderboardEntries,
  upsertLeaderboardEntry,
} from "@/lib/letterline-db";

type DailySolveInput = {
  dateStr?: unknown;
  tier?: unknown;
  solveSeconds?: unknown;
  hintsUsed?: unknown;
  solvedAt?: unknown;
};

type LeaderboardPostBody = {
  playerId?: unknown;
  displayName?: unknown;
  totalSolved?: unknown;
  flawlessSolved?: unknown;
  activeDays?: unknown;
  bestWarmupSec?: unknown;
  bestStandardSec?: unknown;
  bestChallengeSec?: unknown;
  bestGeniusSec?: unknown;
  dailySolves?: unknown;
  dailyDateStr?: unknown;
  dailyTier?: unknown;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeInt(value: unknown, max = 100000): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.round(value)));
}

function sanitizeNullableSec(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.min(86400, Math.round(value));
}

function sanitizeDisplayName(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 24);
}

function sanitizeTier(value: unknown): Tier | null {
  if (
    value === "warmup" ||
    value === "standard" ||
    value === "challenge" ||
    value === "genius"
  ) {
    return value;
  }
  return null;
}

function sanitizeDateStr(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return DATE_RE.test(trimmed) ? trimmed : null;
}

export async function GET(request: Request) {
  if (!getSql()) {
    return NextResponse.json({ configured: false, entries: [] });
  }

  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope");

  if (scope === "daily") {
    const dateStr = sanitizeDateStr(searchParams.get("date"));
    const tier = sanitizeTier(searchParams.get("tier"));
    if (!dateStr || !tier) {
      return NextResponse.json(
        { error: "Valid date (YYYY-MM-DD) and tier are required." },
        { status: 400 },
      );
    }
    try {
      const entries = await getDailyLeaderboard(dateStr, tier, 25);
      return NextResponse.json({
        configured: true,
        scope: "daily",
        dateStr,
        tier,
        entries,
      });
    } catch {
      return NextResponse.json(
        { configured: false, entries: [] },
        { status: 500 },
      );
    }
  }

  try {
    const entries = await getLeaderboard(25);
    return NextResponse.json({ configured: true, scope: "all-time", entries });
  } catch {
    return NextResponse.json(
      { configured: false, entries: [] },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  if (!getSql()) {
    return NextResponse.json({ configured: false, entries: [] });
  }

  let body: LeaderboardPostBody | null = null;
  try {
    body = (await request.json()) as LeaderboardPostBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const displayName = sanitizeDisplayName(body?.displayName);
  if (!displayName) {
    return NextResponse.json(
      { error: "Please enter a display name (1–24 characters)." },
      { status: 400 },
    );
  }

  // Sign-in is optional: use verified Neon Auth user ID when signed in,
  // otherwise use a sanitized client-generated guest ID.
  const session = await getServerSession();
  const rawGuestId =
    typeof body?.playerId === "string"
      ? body.playerId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 48)
      : "";

  const entryId = session
    ? `user:${session.user.id}`
    : rawGuestId
      ? `guest:${rawGuestId}`
      : "";

  if (!entryId) {
    return NextResponse.json({ error: "Missing player ID." }, { status: 400 });
  }

  const sanitizedDailySolves: Array<{
    id: string;
    displayName: string;
    userId: string | null;
    dateStr: string;
    tier: Tier;
    solveSeconds: number;
    hintsUsed: number;
    solvedAt?: string;
  }> = [];

  if (Array.isArray(body?.dailySolves)) {
    for (const raw of body.dailySolves.slice(0, 40)) {
      const item = raw as DailySolveInput;
      const dateStr = sanitizeDateStr(item?.dateStr);
      const tier = sanitizeTier(item?.tier);
      const solveSeconds = sanitizeNullableSec(item?.solveSeconds);
      if (!dateStr || !tier || solveSeconds === null) continue;
      sanitizedDailySolves.push({
        id: entryId,
        displayName,
        userId: session?.user.id ?? null,
        dateStr,
        tier,
        solveSeconds,
        hintsUsed: sanitizeInt(item?.hintsUsed, 999),
        solvedAt:
          typeof item?.solvedAt === "string" && item.solvedAt.length <= 40
            ? item.solvedAt
            : undefined,
      });
    }
  }

  const queryDateStr = sanitizeDateStr(body?.dailyDateStr);
  const queryTier = sanitizeTier(body?.dailyTier);

  try {
    const entries = await upsertLeaderboardEntry({
      id: entryId,
      displayName,
      userId: session?.user.id ?? null,
      totalSolved: sanitizeInt(body?.totalSolved, 50000),
      flawlessSolved: sanitizeInt(body?.flawlessSolved, 50000),
      activeDays: sanitizeInt(body?.activeDays, 10000),
      bestWarmupSec: sanitizeNullableSec(body?.bestWarmupSec),
      bestStandardSec: sanitizeNullableSec(body?.bestStandardSec),
      bestChallengeSec: sanitizeNullableSec(body?.bestChallengeSec),
      bestGeniusSec: sanitizeNullableSec(body?.bestGeniusSec),
    });

    if (sanitizedDailySolves.length > 0) {
      await upsertDailyLeaderboardEntries(sanitizedDailySolves);
    }

    const dailyEntries =
      queryDateStr && queryTier
        ? await getDailyLeaderboard(queryDateStr, queryTier, 25)
        : undefined;

    return NextResponse.json({
      configured: true,
      entryId,
      entries,
      ...(dailyEntries !== undefined ? { dailyEntries } : {}),
    });
  } catch {
    return NextResponse.json(
      {
        configured: false,
        error: "Could not save leaderboard score.",
        entries: [],
      },
      { status: 500 },
    );
  }
}
