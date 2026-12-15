export type Tier = "warmup" | "standard" | "challenge";

export interface TierConfig {
  tier: Tier;
  label: string;
  shortLabel: string;
  gridSize: number;
  minLetters: number;
  maxLetters: number;
  subtitle: string;
}

export const TIER_CONFIG: Record<Tier, TierConfig> = {
  warmup: {
    tier: "warmup",
    label: "Warm-Up",
    shortLabel: "4×4",
    gridSize: 4,
    minLetters: 8,
    maxLetters: 12,
    subtitle: "4×4 · Short idioms",
  },
  standard: {
    tier: "standard",
    label: "Standard",
    shortLabel: "5×5",
    gridSize: 5,
    minLetters: 12,
    maxLetters: 17,
    subtitle: "5×5 · Everyday phrases",
  },
  challenge: {
    tier: "challenge",
    label: "Challenge",
    shortLabel: "6×6",
    gridSize: 6,
    minLetters: 16,
    maxLetters: 24,
    subtitle: "6×6 · Classic proverbs",
  },
};

export const TIER_ORDER: Tier[] = ["warmup", "standard", "challenge"];

export interface Coord {
  r: number;
  c: number;
}

export type CellKey = string; // "r,c"
export type EdgeKey = string; // "r1,c1-r2,c2" (canonical order)

export interface PhraseEntry {
  phrase: string;
  tier: Tier;
  category: string;
}

export interface Puzzle {
  id: string;
  seed: string;
  mode: "daily" | "archive" | "unlimited";
  dateStr?: string;
  tier: Tier;
  size: number;
  phrase: string;
  letters: string;
  wordLengths: number[];
  category: string;
  grid: string[][];
  start: Coord;
  end: Coord;
  rowCounts: number[];
  colCounts: number[];
  solutionPath: Coord[];
  solutionEdges: EdgeKey[];
}

export interface PlayerState {
  edges: EdgeKey[];
  crossed: CellKey[];
}

export interface DualEndTray {
  startCells: Coord[];
  startLetters: string;
  endCells: Coord[]; // ordered from END backward toward START
  endLetters: string; // ordered in reading direction (left-to-right at the end of phrase)
  connected: boolean;
  totalSlots: number;
  slots: Array<{
    letter: string | null;
    source: "start" | "end" | "both" | null;
    wordIndex: number;
  }>;
}

export interface RimLineStatus {
  target: number;
  active: number;
  crossed: number;
  open: number;
  status: "empty" | "partial" | "satisfied" | "exceeded" | "impossible";
}

export type HintKind =
  | "contradiction"
  | "forced_cross"
  | "forced_edge"
  | "solved";

export type HintAction =
  | { type: "remove_edge"; edge: EdgeKey }
  | { type: "add_edge"; edge: EdgeKey }
  | { type: "cross_cells"; cells: Coord[] }
  | { type: "uncross_cell"; cell: Coord };

export interface HintResult {
  kind: HintKind;
  title: string;
  explanation: string;
  highlightCells: Coord[];
  highlightRows: number[];
  highlightCols: number[];
  applyAction?: HintAction;
}
