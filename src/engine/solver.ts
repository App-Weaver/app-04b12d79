import { ORTHO_DIRS } from "./graph";
import type { Coord } from "./types";

export interface SolverInput {
  size: number;
  grid: string[][];
  start: Coord;
  end: Coord;
  rowCounts: number[];
  colCounts: number[];
  targetLetters: string;
}

/**
 * Constraint-propagating DFS backtracking solver.
 * Counts valid non-self-intersecting orthogonal paths from `start` to `end`
 * that spell `targetLetters` and satisfy every row and column rim count.
 * Stops early once `limit` solutions are found (default 2 for uniqueness checks).
 */
export function countSolutions(input: SolverInput, limit = 2): number {
  const { size, grid, start, end, rowCounts, colCounts, targetLetters } = input;
  const totalLen = targetLetters.length;

  if (totalLen < 2) return 0;
  if (grid[start.r][start.c] !== targetLetters[0]) return 0;
  if (grid[end.r][end.c] !== targetLetters[totalLen - 1]) return 0;

  const remRow = rowCounts.slice();
  const remCol = colCounts.slice();
  remRow[start.r]--;
  remCol[start.c]--;
  if (remRow[start.r] < 0 || remCol[start.c] < 0) return 0;

  const visited = new Uint8Array(size * size);
  visited[start.r * size + start.c] = 1;

  let solutions = 0;

  function dfs(r: number, c: number, step: number): void {
    if (solutions >= limit) return;

    const remainingSteps = totalLen - 1 - step;
    if (remainingSteps === 0) {
      if (r === end.r && c === end.c) {
        // Every row & col count must be exactly satisfied
        for (let i = 0; i < size; i++) {
          if (remRow[i] !== 0 || remCol[i] !== 0) return;
        }
        solutions++;
      }
      return;
    }

    const nextChar = targetLetters[step + 1];
    const nextRemaining = remainingSteps - 1;

    for (let d = 0; d < 4; d++) {
      const nr = r + ORTHO_DIRS[d].r;
      const nc = c + ORTHO_DIRS[d].c;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;

      const idx = nr * size + nc;
      if (visited[idx]) continue;
      if (grid[nr][nc] !== nextChar) continue;
      if (remRow[nr] <= 0 || remCol[nc] <= 0) continue;

      // If this isn't the final step, we must not step onto END prematurely
      if (nextRemaining > 0 && nr === end.r && nc === end.c) continue;
      if (nextRemaining === 0 && (nr !== end.r || nc !== end.c)) continue;

      // Manhattan distance & parity pruning toward END
      const dist = Math.abs(nr - end.r) + Math.abs(nc - end.c);
      if (dist > nextRemaining) continue;
      if ((nextRemaining - dist) % 2 !== 0) continue;

      visited[idx] = 1;
      remRow[nr]--;
      remCol[nc]--;

      dfs(nr, nc, step + 1);

      remRow[nr]++;
      remCol[nc]++;
      visited[idx] = 0;

      if (solutions >= limit) return;
    }
  }

  dfs(start.r, start.c, 0);
  return solutions;
}

export function hasUniqueSolution(input: SolverInput): boolean {
  return countSolutions(input, 2) === 1;
}
