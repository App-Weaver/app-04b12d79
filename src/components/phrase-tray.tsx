"use client";

import type { DualEndTray } from "@/engine/types";

interface PhraseTrayProps {
  tray: DualEndTray;
  wordLengths: number[];
  category: string;
  solved: boolean;
  blurred?: boolean;
}

export function PhraseTray({
  tray,
  wordLengths,
  category,
  solved,
  blurred = false,
}: PhraseTrayProps) {
  const wordGroups = wordLengths.reduce<
    Array<{
      wIdx: number;
      slots: Array<DualEndTray["slots"][number] & { globalIdx: number }>;
    }>
  >((acc, len, wIdx) => {
    const startIdx = acc.reduce((sum, g) => sum + g.slots.length, 0);
    acc.push({
      wIdx,
      slots: tray.slots.slice(startIdx, startIdx + len).map((slot, i) => ({
        ...slot,
        globalIdx: startIdx + i,
      })),
    });
    return acc;
  }, []);

  const compact = tray.totalSlots >= 17;

  return (
    <section
      aria-label="Hidden phrase progress"
      className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 shadow-[0_1px_2px_rgba(28,27,24,0.05)] transition-colors 2xl:px-5 2xl:py-3.5"
    >
      <div className="mb-2 flex items-center justify-between text-[11px] font-medium tracking-wide text-[var(--muted)]">
        <span className="uppercase">
          {solved
            ? "Phrase Revealed"
            : blurred
              ? "Hidden Phrase"
              : `Hidden Phrase · ${tray.totalSlots} letters`}
        </span>
        <span
          className={`rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)] transition-[filter,opacity] duration-300 motion-reduce:transition-none ${
            blurred ? "select-none blur-[4px] opacity-60" : ""
          }`}
        >
          {category}
        </span>
      </div>

      <div
        className={`flex flex-wrap items-end justify-center gap-x-4 gap-y-2 pb-0.5 transition-[filter,opacity] duration-300 motion-reduce:transition-none sm:gap-x-5 ${
          blurred ? "pointer-events-none select-none blur-[6px] opacity-65" : ""
        }`}
        aria-hidden={blurred || undefined}
        role="status"
        aria-live="polite"
      >
        {wordGroups.map((group) => (
          <div
            key={group.wIdx}
            className="flex items-end gap-1.5"
            aria-label={`Word ${group.wIdx + 1}, ${group.slots.length} letters`}
          >
            {group.slots.map((slot) => {
              const isStart = slot.source === "start";
              const isEnd = slot.source === "end";
              const isBoth = slot.source === "both";

              let blankStyle =
                "border-[var(--border-strong)] text-transparent";
              if (isBoth || solved) {
                blankStyle =
                  "border-[var(--primary)] text-[var(--primary)]";
              } else if (isStart) {
                blankStyle =
                  "border-[var(--path-start)] text-[var(--path-start)]";
              } else if (isEnd) {
                blankStyle =
                  "border-[var(--path-end)] text-[var(--path-end)]";
              }

              return (
                <span
                  key={slot.globalIdx}
                  className={`inline-flex items-end justify-center border-b-2 pb-0.5 font-mono leading-none font-extrabold transition-all duration-150 ${
                    compact
                      ? "h-6 w-4 text-sm sm:h-7 sm:w-5 sm:text-base 2xl:h-8 2xl:w-6 2xl:text-lg"
                      : "h-7 w-5 text-base sm:h-8 sm:w-6 sm:text-lg 2xl:h-9 2xl:w-7 2xl:text-xl"
                  } ${blankStyle} ${slot.letter ? "animate-pop-spring" : ""}`}
                >
                  {slot.letter ?? "\u00A0"}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
