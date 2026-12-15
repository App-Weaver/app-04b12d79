import { getSql } from "@/lib/db";
import type { Tier } from "@/engine/types";

export interface SolveRecord {
  puzzleId: string;
  mode: "daily" | "archive" | "unlimited";
  dateStr?: string | null;
  tier: Tier;
  solveSeconds: number;
  hintsUsed: number;
  solvedAt: string; // ISO timestamp
}

let schemaReady = false;

export async function ensureLetterlineSchema(): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;
  if (schemaReady) return true;

  await sql`
    CREATE TABLE IF NOT EXISTS letterline_solves (
      user_id TEXT NOT NULL,
      puzzle_id TEXT NOT NULL,
      mode TEXT NOT NULL,
      date_str TEXT,
      tier TEXT NOT NULL,
      solve_seconds INTEGER NOT NULL,
      hints_used INTEGER NOT NULL,
      solved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, puzzle_id)
    )
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_letterline_solves_user_date
    ON letterline_solves (user_id, date_str)
  `;

  schemaReady = true;
  return true;
}

export async function getUserSolves(userId: string): Promise<SolveRecord[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureLetterlineSchema();

  const rows = await sql`
    SELECT puzzle_id, mode, date_str, tier, solve_seconds, hints_used, solved_at
    FROM letterline_solves
    WHERE user_id = ${userId}
    ORDER BY solved_at DESC
    LIMIT 500
  `;

  return rows.map((row) => ({
    puzzleId: String(row.puzzle_id),
    mode:
      row.mode === "daily" || row.mode === "archive" || row.mode === "unlimited"
        ? row.mode
        : "daily",
    dateStr: row.date_str ? String(row.date_str) : null,
    tier:
      row.tier === "warmup" || row.tier === "standard" || row.tier === "challenge"
        ? row.tier
        : "warmup",
    solveSeconds: Number(row.solve_seconds) || 0,
    hintsUsed: Number(row.hints_used) || 0,
    solvedAt:
      row.solved_at instanceof Date
        ? row.solved_at.toISOString()
        : String(row.solved_at),
  }));
}

export async function upsertUserSolves(
  userId: string,
  solves: SolveRecord[],
): Promise<SolveRecord[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureLetterlineSchema();

  for (const s of solves.slice(0, 100)) {
    await sql`
      INSERT INTO letterline_solves (
        user_id, puzzle_id, mode, date_str, tier, solve_seconds, hints_used, solved_at
      )
      VALUES (
        ${userId},
        ${s.puzzleId},
        ${s.mode},
        ${s.dateStr ?? null},
        ${s.tier},
        ${Math.max(0, Math.min(86400, Math.round(s.solveSeconds)))},
        ${Math.max(0, Math.min(999, Math.round(s.hintsUsed)))},
        ${s.solvedAt || new Date().toISOString()}
      )
      ON CONFLICT (user_id, puzzle_id)
      DO UPDATE SET
        solve_seconds = LEAST(letterline_solves.solve_seconds, EXCLUDED.solve_seconds),
        hints_used = LEAST(letterline_solves.hints_used, EXCLUDED.hints_used)
    `;
  }

  return getUserSolves(userId);
}
