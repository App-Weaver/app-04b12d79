import { NextResponse } from "next/server";
import { runAppAi } from "@/lib/app-ai";

type AiClueBody = {
  mode?: unknown;
  phrase?: unknown;
  category?: unknown;
  puzzleId?: unknown;
};

export async function POST(request: Request) {
  let body: AiClueBody | null = null;

  try {
    body = (await request.json()) as AiClueBody;
  } catch {
    return NextResponse.json(
      { ok: false, code: "invalid_request", message: "Invalid request." },
      { status: 400 },
    );
  }

  const mode = body?.mode === "origin" ? "origin" : "clue";
  const phrase =
    typeof body?.phrase === "string"
      ? body.phrase.trim().toUpperCase().slice(0, 60)
      : "";
  const category =
    typeof body?.category === "string"
      ? body.category.trim().slice(0, 40)
      : "";
  const puzzleId =
    typeof body?.puzzleId === "string"
      ? body.puzzleId.replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 120)
      : "";

  if (!phrase || !/^[A-Z ]+$/.test(phrase)) {
    return NextResponse.json(
      { ok: false, code: "invalid_request", message: "Missing valid phrase." },
      { status: 400 },
    );
  }

  const idempotencyKey = puzzleId ? `ll-${mode}:${puzzleId}` : undefined;

  const result =
    mode === "clue"
      ? await runAppAi({
          operation: "rewrite",
          input: `Idiom: ${phrase}${category ? ` (Theme: ${category})` : ""}`,
          instructions:
            "Write one short, playful, spoiler-free crossword-style clue (max 12 words) hinting at the meaning of this English idiom. Never repeat any word from the idiom.",
          maxOutputTokens: 64,
          idempotencyKey,
        })
      : await runAppAi({
          operation: "summarize",
          input: `Idiom: ${phrase}`,
          instructions:
            "Explain the meaning and brief origin of this English idiom in 1 or 2 crisp sentences (max 45 words). Plain text only.",
          maxOutputTokens: 110,
          idempotencyKey,
        });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, message: result.message },
      { status: result.status },
    );
  }

  return NextResponse.json({ ok: true, output: result.output.trim() });
}
