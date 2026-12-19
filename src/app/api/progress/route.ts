import { NextResponse } from "next/server";
import { getServerSession, getSessionUserIds } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import {
  getUserSolves,
  upsertUserSolves,
  type SolveRecord,
} from "@/lib/letterline-db";

const VALID_MODES = new Set(["daily", "archive", "unlimited", "holiday"]);
const VALID_TIERS = new Set(["warmup", "standard", "challenge", "genius"]);

function sanitizeGuestPlayerId(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 48);
  return cleaned.length >= 8 ? cleaned : "";
}

function sanitizeSolves(raw: unknown): SolveRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: SolveRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.puzzleId !== "string" || rec.puzzleId.length < 3 || rec.puzzleId.length > 120) {
      continue;
    }
    const mode = typeof rec.mode === "string" && VALID_MODES.has(rec.mode)
      ? (rec.mode as SolveRecord["mode"])
      : "daily";
    const tier = typeof rec.tier === "string" && VALID_TIERS.has(rec.tier)
      ? (rec.tier as SolveRecord["tier"])
      : "warmup";
    const dateStr =
      typeof rec.dateStr === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rec.dateStr)
        ? rec.dateStr
        : null;
    const phrase =
      typeof rec.phrase === "string" && rec.phrase.trim().length > 0
        ? rec.phrase.trim().slice(0, 120)
        : null;
    const solveSeconds =
      typeof rec.solveSeconds === "number" && Number.isFinite(rec.solveSeconds)
        ? Math.max(0, Math.min(86400, Math.round(rec.solveSeconds)))
        : 0;
    const hintsUsed =
      typeof rec.hintsUsed === "number" && Number.isFinite(rec.hintsUsed)
        ? Math.max(0, Math.min(999, Math.round(rec.hintsUsed)))
        : 0;
    const solvedAt =
      typeof rec.solvedAt === "string" && !Number.isNaN(Date.parse(rec.solvedAt))
        ? new Date(rec.solvedAt).toISOString()
        : new Date().toISOString();

    out.push({
      puzzleId: rec.puzzleId,
      mode,
      dateStr,
      tier,
      phrase,
      solveSeconds,
      hintsUsed,
      solvedAt,
    });
  }
  return out;
}

export async function GET(request: Request) {
  const session = await getServerSession();
  const url = new URL(request.url);
  const guestId = sanitizeGuestPlayerId(url.searchParams.get("playerId"));
  const ownerIds = session
    ? getSessionUserIds(session)
    : guestId
      ? [`guest:${guestId}`]
      : [];

  if (ownerIds.length === 0) {
    return NextResponse.json(
      { error: "Missing session or valid playerId" },
      { status: 400 },
    );
  }
  if (!getSql()) {
    return NextResponse.json({ synced: false, reason: "db_unconfigured", solves: [] });
  }
  try {
    const solves = await getUserSolves(ownerIds);
    return NextResponse.json({ synced: true, solves });
  } catch {
    return NextResponse.json(
      { synced: false, reason: "db_error", solves: [] },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!getSql()) {
    return NextResponse.json({ synced: false, reason: "db_unconfigured", solves: [] });
  }

  let body: { solves?: unknown; playerId?: unknown } | null = null;
  try {
    body = (await request.json()) as { solves?: unknown; playerId?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const guestId = sanitizeGuestPlayerId(body?.playerId);
  const ownerId = session ? session.user.id : guestId ? `guest:${guestId}` : "";
  if (!ownerId) {
    return NextResponse.json(
      { error: "Missing session or valid playerId" },
      { status: 400 },
    );
  }

  const incoming = sanitizeSolves(body?.solves);
  const readOwnerIds = session ? getSessionUserIds(session) : [ownerId];
  try {
    await upsertUserSolves(ownerId, incoming);
    const solves = await getUserSolves(readOwnerIds);
    return NextResponse.json({ synced: true, solves });
  } catch {
    return NextResponse.json(
      { synced: false, reason: "db_error", solves: [] },
      { status: 500 },
    );
  }
}
