import { generatePuzzle } from "./generator";
import type { PhraseEntry, Puzzle } from "./types";

export interface HolidayPhraseEntry extends PhraseEntry {
  index: number;
}

export const HOLIDAY_PHRASES: readonly HolidayPhraseEntry[] = [
  // Warm-Up (4x4, 8-12 letters)
  { index: 0, phrase: "JINGLE BELLS", tier: "warmup", category: "Holiday" },
  { index: 1, phrase: "SILENT NIGHT", tier: "warmup", category: "Holiday" },
  { index: 2, phrase: "SNOWY NIGHT", tier: "warmup", category: "Holiday" },
  { index: 3, phrase: "MERRY CHEER", tier: "warmup", category: "Holiday" },
  { index: 4, phrase: "FROSTY AIR", tier: "warmup", category: "Holiday" },
  { index: 5, phrase: "HOLLY JOLLY", tier: "warmup", category: "Holiday" },

  // Standard (5x5, 12-17 letters)
  { index: 6, phrase: "DECK THE HALLS", tier: "standard", category: "Holiday" },
  { index: 7, phrase: "PEACE ON EARTH", tier: "standard", category: "Holiday" },
  { index: 8, phrase: "MISTLETOE KISS", tier: "standard", category: "Holiday" },
  { index: 9, phrase: "SILVER BELLS RING", tier: "standard", category: "Holiday" },
  { index: 10, phrase: "WINTER WONDERLAND", tier: "standard", category: "Holiday" },
  { index: 11, phrase: "GINGERBREAD HOUSE", tier: "standard", category: "Holiday" },

  // Challenge (6x6, 16-24 letters)
  { index: 12, phrase: "LET IT SNOW LET IT SNOW", tier: "challenge", category: "Holiday" },
  { index: 13, phrase: "VISIONS OF SUGAR PLUMS", tier: "challenge", category: "Holiday" },
  { index: 14, phrase: "ROASTING ON AN OPEN FIRE", tier: "challenge", category: "Holiday" },
  { index: 15, phrase: "DASHING THROUGH THE SNOW", tier: "challenge", category: "Holiday" },
  { index: 16, phrase: "TWELVE DAYS OF CHRISTMAS", tier: "challenge", category: "Holiday" },
  { index: 17, phrase: "TIDINGS OF COMFORT AND JOY", tier: "challenge", category: "Holiday" },

  // Genius (7x7, 24-34 letters)
  { index: 18, phrase: "WE WISH YOU A MERRY CHRISTMAS", tier: "genius", category: "Holiday" },
  { index: 19, phrase: "ALL I WANT FOR CHRISTMAS IS YOU", tier: "genius", category: "Holiday" },
  { index: 20, phrase: "ROCKING AROUND THE CHRISTMAS TREE", tier: "genius", category: "Holiday" },
  { index: 21, phrase: "CHESTNUTS ROASTING ON AN OPEN FIRE", tier: "genius", category: "Holiday" },
  { index: 22, phrase: "IT IS THE MOST WONDERFUL TIME OF YEAR", tier: "genius", category: "Holiday" },
  { index: 23, phrase: "GOOD TIDINGS WE BRING TO YOU AND KIN", tier: "genius", category: "Holiday" },
];

/**
 * The Holiday Event is available every year strictly from December 1 to December 31.
 */
export function isHolidayEventActive(dateStr: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return false;
  const month = Number(match[2]);
  const day = Number(match[3]);
  return month === 12 && day >= 1 && day <= 31;
}

export function getHolidayEventYear(dateStr: string): number {
  const match = /^(\d{4})-/.exec(dateStr);
  return match ? Number(match[1]) : new Date().getFullYear();
}

export function getHolidayDaysRemaining(dateStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return 0;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month !== 12 || day < 1 || day > 31) return 0;
  return 31 - day + 1;
}

export function getHolidayPuzzleId(year: number, index: number): string {
  return `holiday:${year}:${index}`;
}

export function getHolidayPuzzle(year: number, index: number): Puzzle {
  const safeIdx = Math.max(0, Math.min(HOLIDAY_PHRASES.length - 1, Math.floor(index)));
  const entry = HOLIDAY_PHRASES[safeIdx];
  const puzzle = generatePuzzle({
    seed: `letterline-holiday:${year}:${safeIdx}`,
    tier: entry.tier,
    mode: "holiday",
    id: getHolidayPuzzleId(year, safeIdx),
    phraseEntry: entry,
  });
  return {
    ...puzzle,
    holidayIndex: safeIdx,
    holidayYear: year,
  };
}
