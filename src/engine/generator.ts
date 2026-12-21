import phrasesData from "../data/phrases.json";
import { edgeKey, ORTHO_DIRS } from "./graph";
import { createSeededRng, hashString, type SeededRng } from "./prng";
import { hasUniqueSolution } from "./solver";
import {
  TIER_CONFIG,
  type Coord,
  type PhraseEntry,
  type Puzzle,
  type PuzzleMode,
  type Tier,
} from "./types";

const PHRASES = phrasesData as PhraseEntry[];

const PHRASES_BY_TIER: Record<Tier, PhraseEntry[]> = {
  warmup: PHRASES.filter((p) => p.tier === "warmup"),
  standard: PHRASES.filter((p) => p.tier === "standard"),
  challenge: PHRASES.filter((p) => p.tier === "challenge"),
  genius: PHRASES.filter((p) => p.tier === "genius"),
};

// English frequency-weighted decoy pool (excludes Q, X, Z, J to avoid awkward clusters)
const DECOY_WEIGHTS: Array<[string, number]> = [
  ["E", 12],
  ["T", 9],
  ["A", 8],
  ["O", 8],
  ["I", 7],
  ["N", 7],
  ["S", 6],
  ["R", 6],
  ["H", 6],
  ["L", 4],
  ["D", 4],
  ["C", 3],
  ["U", 3],
  ["M", 3],
  ["F", 2],
  ["P", 2],
  ["G", 2],
  ["W", 2],
  ["Y", 2],
  ["B", 2],
  ["V", 1],
  ["K", 1],
];

const DECOY_BAG: string[] = [];
for (const [letter, weight] of DECOY_WEIGHTS) {
  for (let i = 0; i < weight; i++) {
    DECOY_BAG.push(letter);
  }
}

export function getPhrasesByTier(tier: Tier): readonly PhraseEntry[] {
  return PHRASES_BY_TIER[tier];
}

export function getAllPhrases(): readonly PhraseEntry[] {
  return PHRASES;
}

export function getCategories(): string[] {
  const seen = new Set<string>();
  for (const p of PHRASES) seen.add(p.category);
  return Array.from(seen).sort();
}

export function parsePhrase(phrase: string): {
  letters: string;
  wordLengths: number[];
} {
  const words = phrase
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Z]/g, ""))
    .filter((w) => w.length > 0);
  return {
    letters: words.join(""),
    wordLengths: words.map((w) => w.length),
  };
}

function generateSelfAvoidingPath(
  size: number,
  targetLength: number,
  rng: SeededRng,
): Coord[] | null {
  const totalCells = size * size;
  if (targetLength < 2 || targetLength > totalCells) return null;

  // Try several randomized starts with a small DFS node budget each
  const startCandidates: Coord[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      startCandidates.push({ r, c });
    }
  }
  const shuffledStarts = rng.shuffle(startCandidates);

  for (let sIdx = 0; sIdx < Math.min(shuffledStarts.length, 8); sIdx++) {
    const start = shuffledStarts[sIdx];
    const visited = new Uint8Array(totalCells);
    const path: Coord[] = [start];
    visited[start.r * size + start.c] = 1;
    let nodesVisited = 0;
    const nodeBudget = size <= 4 ? 120 : size === 5 ? 240 : size === 6 ? 420 : 800;

    const dfs = (r: number, c: number): boolean => {
      if (path.length === targetLength) {
        const end = path[path.length - 1];
        const dist = Math.abs(end.r - start.r) + Math.abs(end.c - start.c);
        // Prefer non-adjacent start & end when possible
        return dist >= 2 || nodesVisited > nodeBudget * 0.7;
      }
      if (nodesVisited >= nodeBudget) return false;
      nodesVisited++;

      const neighbors: Array<{ r: number; c: number; score: number }> = [];
      for (let d = 0; d < 4; d++) {
        const nr = r + ORTHO_DIRS[d].r;
        const nc = c + ORTHO_DIRS[d].c;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        if (visited[nr * size + nc]) continue;

        // Count onward degree for light Warnsdorff heuristic + randomness
        let onward = 0;
        for (let d2 = 0; d2 < 4; d2++) {
          const rr = nr + ORTHO_DIRS[d2].r;
          const cc = nc + ORTHO_DIRS[d2].c;
          if (rr >= 0 && rr < size && cc >= 0 && cc < size && !visited[rr * size + cc]) {
            onward++;
          }
        }
        // Avoid dead-ends early unless near final step
        const remaining = targetLength - path.length - 1;
        if (remaining > 0 && onward === 0) continue;

        neighbors.push({
          r: nr,
          c: nc,
          score: onward * 0.35 + rng.next() * 2.5,
        });
      }

      neighbors.sort((a, b) => a.score - b.score);

      for (const n of neighbors) {
        visited[n.r * size + n.c] = 1;
        path.push({ r: n.r, c: n.c });
        if (dfs(n.r, n.c)) return true;
        path.pop();
        visited[n.r * size + n.c] = 0;
      }

      return false;
    };

    if (dfs(start.r, start.c)) {
      return path;
    }
  }

  return null;
}

function buildBoardFromPath(
  size: number,
  path: Coord[],
  letters: string,
  rng: SeededRng,
): { grid: string[][]; rowCounts: number[]; colCounts: number[] } {
  const grid: string[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => ""),
  );
  const rowCounts = new Array<number>(size).fill(0);
  const colCounts = new Array<number>(size).fill(0);

  for (let i = 0; i < path.length; i++) {
    const { r, c } = path[i];
    grid[r][c] = letters[i];
    rowCounts[r]++;
    colCounts[c]++;
  }

  // Fill decoy cells with English-frequency-weighted letters
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] !== "") continue;
      // Slight preference against duplicating orthogonal neighbor letters to reduce ambiguity
      let candidate = rng.pick(DECOY_BAG);
      for (let retry = 0; retry < 3; retry++) {
        let clashes = false;
        for (const d of ORTHO_DIRS) {
          const nr = r + d.r;
          const nc = c + d.c;
          if (nr >= 0 && nr < size && nc >= 0 && nc < size && grid[nr][nc] === candidate) {
            clashes = true;
            break;
          }
        }
        if (!clashes) break;
        candidate = rng.pick(DECOY_BAG);
      }
      grid[r][c] = candidate;
    }
  }

  return { grid, rowCounts, colCounts };
}

export interface GeneratePuzzleOptions {
  seed: string;
  tier: Tier;
  mode: PuzzleMode;
  dateStr?: string;
  id?: string;
  phraseEntry?: PhraseEntry;
  category?: string;
}

export function generatePuzzle(options: GeneratePuzzleOptions): Puzzle {
  const { seed, tier, mode, dateStr, category } = options;
  const config = TIER_CONFIG[tier];
  const size = config.gridSize;
  const rng = createSeededRng(seed);

  const tierPool = PHRASES_BY_TIER[tier];
  const filteredPool =
    category && category !== "All"
      ? tierPool.filter((p) => p.category === category)
      : tierPool;
  const pool = filteredPool.length > 0 ? filteredPool : tierPool;
  const chosenPhrase = options.phraseEntry ?? rng.pick(pool);
  const { letters, wordLengths } = parsePhrase(chosenPhrase.phrase);

  const maxAttempts = 60;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const path = generateSelfAvoidingPath(size, letters.length, rng);
    if (!path) continue;

    const start = path[0];
    const end = path[path.length - 1];

    // Try up to 4 decoy fills per path before regenerating path
    for (let decoyTry = 0; decoyTry < 4; decoyTry++) {
      const { grid, rowCounts, colCounts } = buildBoardFromPath(
        size,
        path,
        letters,
        rng,
      );

      if (
        hasUniqueSolution({
          size,
          grid,
          start,
          end,
          rowCounts,
          colCounts,
          targetLetters: letters,
        })
      ) {
        const solutionEdges: string[] = [];
        for (let i = 0; i < path.length - 1; i++) {
          solutionEdges.push(edgeKey(path[i], path[i + 1]));
        }

        return {
          id: options.id ?? `${mode}:${dateStr ?? seed}:${tier}`,
          seed,
          mode,
          dateStr,
          tier,
          size,
          phrase: chosenPhrase.phrase,
          letters,
          wordLengths,
          category: chosenPhrase.category,
          grid,
          start,
          end,
          rowCounts,
          colCounts,
          solutionPath: path,
          solutionEdges,
        };
      }
    }
  }

  throw new Error(`Failed to generate unique Letterline puzzle for seed=${seed} tier=${tier}`);
}

function daysSinceEpoch(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = Date.UTC(y, (m || 1) - 1, d || 1);
  return Math.floor(utc / 86400000);
}

export function getDailyPuzzle(
  dateStr: string,
  tier: Tier,
  mode: "daily" | "archive" = "daily",
): Puzzle {
  const pool = PHRASES_BY_TIER[tier];
  // Deterministic non-repeating rotation across calendar days
  const dayIndex = Math.abs(daysSinceEpoch(dateStr));
  const tierOffset = hashString(`letterline-offset:${tier}`) % pool.length;
  // Use a coprime stride so consecutive days step smoothly through the bank
  const stride = pool.length > 7 ? 7 : 1;
  const phraseIdx = (dayIndex * stride + tierOffset) % pool.length;
  const phraseEntry = pool[phraseIdx];

  return generatePuzzle({
    seed: `letterline-daily:${dateStr}:${tier}`,
    tier,
    mode,
    dateStr,
    id: `daily:${dateStr}:${tier}`,
    phraseEntry,
  });
}

export function getInitialDailyPuzzle(today: string, archiveDate?: string | null): Puzzle {
  if (archiveDate && archiveDate < today && /^\d{4}-\d{2}-\d{2}$/.test(archiveDate)) {
    const parsed = new Date(`${archiveDate}T00:00:00Z`);
    if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === archiveDate) {
      return getDailyPuzzle(archiveDate, "warmup", "archive");
    }
  }
  return getDailyPuzzle(today, "warmup", "daily");
}

export function getUnlimitedPuzzle(
  tier: Tier,
  nonce?: string,
  category?: string,
): Puzzle {
  const catTag = category && category !== "All" ? `:${category}` : "";
  const uniqueSeed =
    nonce ??
    `unlimited:${tier}${catTag}:${Date.now()}:${Math.floor(Math.random() * 1e9)}`;
  return generatePuzzle({
    seed: uniqueSeed,
    tier,
    mode: "unlimited",
    id: `unlimited:${uniqueSeed}`,
    category,
  });
}

export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
