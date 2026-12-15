import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import {
  getUserSolves,
  upsertUserSolves,
  type SolveRecord,
} from "@/lib/letterline-db";

const VALID_MODES = new Set(["daily", "archive", "unlimited"]);
const VALID_TIERS = new Set(["warmup", "standard", "challenge", "genius"]);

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

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!getSql()) {
    return NextResponse.json({ synced: false, reason: "db_unconfigured", solves: [] });
  }
  try {
    const solves = await getUserSolves(session.user.id);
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
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!getSql()) {
    return NextResponse.json({ synced: false, reason: "db_unconfigured", solves: [] });
  }

  let body: { solves?: unknown } | null = null;
  try {
    body = (await request.json()) as { solves?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const incoming = sanitizeSolves(body?.solves);
  try {
    const solves = await upsertUserSolves(session.user.id, incoming);
    return NextResponse.json({ synced: true, solves });
  } catch {
    return NextResponse.json(
      { synced: false, reason: "db_error", solves: [] },
      { status: 500 },
    );
  }
}
