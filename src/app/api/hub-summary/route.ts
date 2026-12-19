import { NextResponse } from "next/server";
import { getServerSession, getSessionUserIds } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import { buildDailyProgressReports } from "@/lib/hub-progress";
import { getUserSolves } from "@/lib/letterline-db";

export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!getSql()) {
    return NextResponse.json({
      synced: false,
      reason: "db_unconfigured",
      gameId: "letterline",
      reports: [],
    });
  }

  const url = new URL(request.url);
  const rawDays = Number.parseInt(url.searchParams.get("days") ?? "14", 10);
  const days = Number.isFinite(rawDays) ? Math.max(1, Math.min(60, rawDays)) : 14;

  try {
    const solves = await getUserSolves(getSessionUserIds(session));
    const reports = buildDailyProgressReports(solves, { days });
    const bestSolveSeconds = solves.reduce<number | null>(
      (best, s) => (best === null || s.solveSeconds < best ? s.solveSeconds : best),
      null,
    );

    return NextResponse.json({
      synced: true,
      gameId: "letterline",
      reports,
      stats: {
        totalSolved: solves.length,
        bestSolveSeconds,
      },
    });
  } catch {
    return NextResponse.json(
      { synced: false, reason: "db_error", gameId: "letterline", reports: [] },
      { status: 500 },
    );
  }
}
