import { getSql } from "@/lib/db";
import type { PuzzleMode, Tier } from "@/engine/types";

export interface SolveRecord {
  puzzleId: string;
  mode: PuzzleMode;
  dateStr?: string | null;
  tier: Tier;
  phrase?: string | null;
  solveSeconds: number;
  hintsUsed: number;
  solvedAt: string; // ISO timestamp
}

export interface LeaderboardEntry {
  id: string;
  displayName: string;
  totalSolved: number;
  flawlessSolved: number;
  activeDays: number;
  bestWarmupSec: number | null;
  bestStandardSec: number | null;
  bestChallengeSec: number | null;
  bestGeniusSec: number | null;
  updatedAt: string;
}

export interface DailyLeaderboardEntry {
  id: string;
  displayName: string;
  dateStr: string;
  tier: Tier;
  solveSeconds: number;
  hintsUsed: number;
  solvedAt: string;
}

let schemaReady = false;
let schemaPromise: Promise<boolean> | null = null;

export async function ensureLetterlineSchema(): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;
  if (schemaReady) return true;
  if (schemaPromise) return schemaPromise;

  schemaPromise = (async () => {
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
      ALTER TABLE letterline_solves
      ADD COLUMN IF NOT EXISTS phrase TEXT
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS idx_letterline_solves_user_date
      ON letterline_solves (user_id, date_str)
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS letterline_leaderboard (
        id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        user_id TEXT,
        total_solved INTEGER NOT NULL DEFAULT 0,
        flawless_solved INTEGER NOT NULL DEFAULT 0,
        active_days INTEGER NOT NULL DEFAULT 0,
        best_warmup_sec INTEGER,
        best_standard_sec INTEGER,
        best_challenge_sec INTEGER,
        best_genius_sec INTEGER,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      ALTER TABLE letterline_leaderboard
      ADD COLUMN IF NOT EXISTS best_genius_sec INTEGER
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS idx_letterline_leaderboard_rank
      ON letterline_leaderboard (total_solved DESC, flawless_solved DESC, updated_at ASC)
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS letterline_daily_leaderboard (
        date_str TEXT NOT NULL,
        tier TEXT NOT NULL,
        entry_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        user_id TEXT,
        solve_seconds INTEGER NOT NULL,
        hints_used INTEGER NOT NULL DEFAULT 0,
        solved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (date_str, tier, entry_id)
      )
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS idx_letterline_daily_lb_rank
      ON letterline_daily_leaderboard (date_str, tier, solve_seconds ASC, hints_used ASC, solved_at ASC)
    `;

    schemaReady = true;
    return true;
  })().catch((err) => {
    schemaPromise = null;
    throw err;
  });

  return schemaPromise;
}

export async function getLeaderboard(limit = 25): Promise<LeaderboardEntry[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureLetterlineSchema();

  const rows = await sql`
    SELECT
      id,
      display_name,
      total_solved,
      flawless_solved,
      active_days,
      best_warmup_sec,
      best_standard_sec,
      best_challenge_sec,
      best_genius_sec,
      updated_at
    FROM letterline_leaderboard
    WHERE total_solved > 0
    ORDER BY total_solved DESC, flawless_solved DESC, active_days DESC, updated_at ASC
    LIMIT ${Math.max(1, Math.min(50, limit))}
  `;

  return rows.map((row) => ({
    id: String(row.id),
    displayName: String(row.display_name),
    totalSolved: Number(row.total_solved) || 0,
    flawlessSolved: Number(row.flawless_solved) || 0,
    activeDays: Number(row.active_days) || 0,
    bestWarmupSec:
      row.best_warmup_sec === null || row.best_warmup_sec === undefined
        ? null
        : Number(row.best_warmup_sec),
    bestStandardSec:
      row.best_standard_sec === null || row.best_standard_sec === undefined
        ? null
        : Number(row.best_standard_sec),
    bestChallengeSec:
      row.best_challenge_sec === null || row.best_challenge_sec === undefined
        ? null
        : Number(row.best_challenge_sec),
    bestGeniusSec:
      row.best_genius_sec === null || row.best_genius_sec === undefined
        ? null
        : Number(row.best_genius_sec),
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at),
  }));
}

export async function upsertLeaderboardEntry(entry: {
  id: string;
  displayName: string;
  userId?: string | null;
  totalSolved: number;
  flawlessSolved: number;
  activeDays: number;
  bestWarmupSec: number | null;
  bestStandardSec: number | null;
  bestChallengeSec: number | null;
  bestGeniusSec?: number | null;
}): Promise<LeaderboardEntry[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureLetterlineSchema();

  await sql`
    INSERT INTO letterline_leaderboard (
      id,
      display_name,
      user_id,
      total_solved,
      flawless_solved,
      active_days,
      best_warmup_sec,
      best_standard_sec,
      best_challenge_sec,
      best_genius_sec,
      updated_at
    )
    VALUES (
      ${entry.id},
      ${entry.displayName},
      ${entry.userId ?? null},
      ${entry.totalSolved},
      ${entry.flawlessSolved},
      ${entry.activeDays},
      ${entry.bestWarmupSec},
      ${entry.bestStandardSec},
      ${entry.bestChallengeSec},
      ${entry.bestGeniusSec ?? null},
      NOW()
    )
    ON CONFLICT (id)
    DO UPDATE SET
      display_name = EXCLUDED.display_name,
      user_id = COALESCE(EXCLUDED.user_id, letterline_leaderboard.user_id),
      total_solved = GREATEST(letterline_leaderboard.total_solved, EXCLUDED.total_solved),
      flawless_solved = GREATEST(letterline_leaderboard.flawless_solved, EXCLUDED.flawless_solved),
      active_days = GREATEST(letterline_leaderboard.active_days, EXCLUDED.active_days),
      best_warmup_sec = CASE
        WHEN letterline_leaderboard.best_warmup_sec IS NULL THEN EXCLUDED.best_warmup_sec
        WHEN EXCLUDED.best_warmup_sec IS NULL THEN letterline_leaderboard.best_warmup_sec
        ELSE LEAST(letterline_leaderboard.best_warmup_sec, EXCLUDED.best_warmup_sec)
      END,
      best_standard_sec = CASE
        WHEN letterline_leaderboard.best_standard_sec IS NULL THEN EXCLUDED.best_standard_sec
        WHEN EXCLUDED.best_standard_sec IS NULL THEN letterline_leaderboard.best_standard_sec
        ELSE LEAST(letterline_leaderboard.best_standard_sec, EXCLUDED.best_standard_sec)
      END,
      best_challenge_sec = CASE
        WHEN letterline_leaderboard.best_challenge_sec IS NULL THEN EXCLUDED.best_challenge_sec
        WHEN EXCLUDED.best_challenge_sec IS NULL THEN letterline_leaderboard.best_challenge_sec
        ELSE LEAST(letterline_leaderboard.best_challenge_sec, EXCLUDED.best_challenge_sec)
      END,
      best_genius_sec = CASE
        WHEN letterline_leaderboard.best_genius_sec IS NULL THEN EXCLUDED.best_genius_sec
        WHEN EXCLUDED.best_genius_sec IS NULL THEN letterline_leaderboard.best_genius_sec
        ELSE LEAST(letterline_leaderboard.best_genius_sec, EXCLUDED.best_genius_sec)
      END,
      updated_at = NOW()
  `;

  await sql`
    UPDATE letterline_daily_leaderboard
    SET display_name = ${entry.displayName}
    WHERE entry_id = ${entry.id}
  `;

  return getLeaderboard(25);
}

export async function getDailyLeaderboard(
  dateStr: string,
  tier: Tier,
  limit = 25,
): Promise<DailyLeaderboardEntry[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureLetterlineSchema();

  const rows = await sql`
    SELECT
      entry_id,
      display_name,
      date_str,
      tier,
      solve_seconds,
      hints_used,
      solved_at
    FROM letterline_daily_leaderboard
    WHERE date_str = ${dateStr} AND tier = ${tier} AND solve_seconds >= 0
    ORDER BY solve_seconds ASC, hints_used ASC, solved_at ASC
    LIMIT ${Math.max(1, Math.min(50, limit))}
  `;

  return rows.map((row) => ({
    id: String(row.entry_id),
    displayName: String(row.display_name),
    dateStr: String(row.date_str),
    tier:
      row.tier === "warmup" ||
      row.tier === "standard" ||
      row.tier === "challenge" ||
      row.tier === "genius"
        ? row.tier
        : tier,
    solveSeconds: Number(row.solve_seconds) || 0,
    hintsUsed: Number(row.hints_used) || 0,
    solvedAt:
      row.solved_at instanceof Date
        ? row.solved_at.toISOString()
        : String(row.solved_at),
  }));
}

export async function upsertDailyLeaderboardEntries(
  entries: Array<{
    id: string;
    displayName: string;
    userId?: string | null;
    dateStr: string;
    tier: Tier;
    solveSeconds: number;
    hintsUsed: number;
    solvedAt?: string;
  }>,
): Promise<void> {
  const sql = getSql();
  if (!sql || entries.length === 0) return;
  await ensureLetterlineSchema();

  for (const e of entries.slice(0, 40)) {
    await sql`
      INSERT INTO letterline_daily_leaderboard (
        date_str,
        tier,
        entry_id,
        display_name,
        user_id,
        solve_seconds,
        hints_used,
        solved_at
      )
      VALUES (
        ${e.dateStr},
        ${e.tier},
        ${e.id},
        ${e.displayName},
        ${e.userId ?? null},
        ${Math.max(0, Math.min(86400, Math.round(e.solveSeconds)))},
        ${Math.max(0, Math.min(999, Math.round(e.hintsUsed)))},
        ${e.solvedAt || new Date().toISOString()}
      )
      ON CONFLICT (date_str, tier, entry_id)
      DO UPDATE SET
        display_name = EXCLUDED.display_name,
        user_id = COALESCE(EXCLUDED.user_id, letterline_daily_leaderboard.user_id),
        solve_seconds = LEAST(letterline_daily_leaderboard.solve_seconds, EXCLUDED.solve_seconds),
        hints_used = CASE
          WHEN EXCLUDED.solve_seconds < letterline_daily_leaderboard.solve_seconds THEN EXCLUDED.hints_used
          WHEN EXCLUDED.solve_seconds = letterline_daily_leaderboard.solve_seconds
            THEN LEAST(letterline_daily_leaderboard.hints_used, EXCLUDED.hints_used)
          ELSE letterline_daily_leaderboard.hints_used
        END
    `;
  }
}

export async function getUserSolves(userIdOrIds: string | string[]): Promise<SolveRecord[]> {
  const sql = getSql();
  if (!sql) return [];
  const userIds = Array.from(
    new Set(
      (Array.isArray(userIdOrIds) ? userIdOrIds : [userIdOrIds])
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  );
  if (userIds.length === 0) return [];
  await ensureLetterlineSchema();

  const rows =
    userIds.length === 1
      ? await sql`
          SELECT puzzle_id, mode, date_str, tier, phrase, solve_seconds, hints_used, solved_at
          FROM letterline_solves
          WHERE user_id = ${userIds[0]}
          ORDER BY solved_at DESC
          LIMIT 500
        `
      : await sql`
          SELECT
            puzzle_id,
            (ARRAY_AGG(mode ORDER BY solved_at DESC))[1] AS mode,
            MAX(date_str) AS date_str,
            (ARRAY_AGG(tier ORDER BY solved_at DESC))[1] AS tier,
            MAX(phrase) AS phrase,
            MIN(solve_seconds) AS solve_seconds,
            MIN(hints_used) AS hints_used,
            MAX(solved_at) AS solved_at
          FROM letterline_solves
          WHERE user_id = ANY(${userIds})
          GROUP BY puzzle_id
          ORDER BY MAX(solved_at) DESC
          LIMIT 500
        `;

  return rows.map((row) => ({
    puzzleId: String(row.puzzle_id),
    mode:
      row.mode === "daily" ||
      row.mode === "archive" ||
      row.mode === "unlimited" ||
      row.mode === "holiday"
        ? row.mode
        : "daily",
    dateStr: row.date_str ? String(row.date_str) : null,
    tier:
      row.tier === "warmup" ||
      row.tier === "standard" ||
      row.tier === "challenge" ||
      row.tier === "genius"
        ? row.tier
        : "warmup",
    phrase: row.phrase ? String(row.phrase) : null,
    solveSeconds: Number(row.solve_seconds) || 0,
    hintsUsed: Number(row.hints_used) || 0,
    solvedAt:
      row.solved_at instanceof Date
        ? row.solved_at.toISOString()
        : String(row.solved_at),
  }));
}

export async function getUserSolveAggregateStats(
  userIdOrIds: string | string[],
): Promise<{ totalSolved: number; bestSolveSeconds: number | null }> {
  const sql = getSql();
  if (!sql) return { totalSolved: 0, bestSolveSeconds: null };
  const userIds = Array.from(
    new Set(
      (Array.isArray(userIdOrIds) ? userIdOrIds : [userIdOrIds])
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  );
  if (userIds.length === 0) return { totalSolved: 0, bestSolveSeconds: null };
  await ensureLetterlineSchema();

  const rows =
    userIds.length === 1
      ? await sql`
          SELECT
            COUNT(DISTINCT puzzle_id) AS total_solved,
            MIN(solve_seconds) AS best_solve_seconds
          FROM letterline_solves
          WHERE user_id = ${userIds[0]}
        `
      : await sql`
          SELECT
            COUNT(DISTINCT puzzle_id) AS total_solved,
            MIN(solve_seconds) AS best_solve_seconds
          FROM letterline_solves
          WHERE user_id = ANY(${userIds})
        `;

  const row = rows[0];
  return {
    totalSolved: Number(row?.total_solved) || 0,
    bestSolveSeconds:
      row?.best_solve_seconds === null || row?.best_solve_seconds === undefined
        ? null
        : Number(row.best_solve_seconds),
  };
}

export async function upsertUserSolves(
  userId: string,
  solves: SolveRecord[],
): Promise<SolveRecord[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureLetterlineSchema();

  for (const s of solves.slice(0, 500)) {
    await sql`
      INSERT INTO letterline_solves (
        user_id, puzzle_id, mode, date_str, tier, phrase, solve_seconds, hints_used, solved_at
      )
      VALUES (
        ${userId},
        ${s.puzzleId},
        ${s.mode},
        ${s.dateStr ?? null},
        ${s.tier},
        ${s.phrase ?? null},
        ${Math.max(0, Math.min(86400, Math.round(s.solveSeconds)))},
        ${Math.max(0, Math.min(999, Math.round(s.hintsUsed)))},
        ${s.solvedAt || new Date().toISOString()}
      )
      ON CONFLICT (user_id, puzzle_id)
      DO UPDATE SET
        phrase = COALESCE(letterline_solves.phrase, EXCLUDED.phrase),
        solve_seconds = LEAST(letterline_solves.solve_seconds, EXCLUDED.solve_seconds),
        hints_used = LEAST(letterline_solves.hints_used, EXCLUDED.hints_used)
    `;
  }

  return getUserSolves(userId);
}
