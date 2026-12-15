import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import {
  getLeaderboard,
  upsertLeaderboardEntry,
} from "@/lib/letterline-db";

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
};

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

export async function GET() {
  if (!getSql()) {
    return NextResponse.json({ configured: false, entries: [] });
  }
  try {
    const entries = await getLeaderboard(25);
    return NextResponse.json({ configured: true, entries });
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

    return NextResponse.json({ configured: true, entryId, entries });
  } catch {
    return NextResponse.json(
      { configured: false, error: "Could not save leaderboard score.", entries: [] },
      { status: 500 },
    );
  }
}
