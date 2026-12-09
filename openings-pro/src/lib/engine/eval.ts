import type { EngineLine } from "./uci";

export interface WhiteEval {
  /** Centipawns from White's point of view. Null when the score is a mate. */
  cp: number | null;
  /** Moves until mate, from White's point of view. Positive means White mates. */
  mate: number | null;
}

/** Stockfish scores are from the side to move. Flip them so the bar is always White's view. */
export function scoreToWhite(score: EngineLine["score"], turn: "w" | "b"): WhiteEval {
  const sign = turn === "w" ? 1 : -1;
  if (score.type === "mate") return { cp: null, mate: sign * score.value };
  return { cp: sign * score.value, mate: null };
}

/**
 * Rough chance the position is better for White, 0–100.
 * The curve is the one Lichess uses for its evaluation bar.
 */
export function whiteWinPercent(evaluation: WhiteEval): number {
  if (evaluation.mate !== null) {
    if (evaluation.mate > 0) return 100;
    if (evaluation.mate < 0) return 0;
    return 50;
  }
  if (evaluation.cp === null) return 50;
  const cp = Math.max(-1000, Math.min(1000, evaluation.cp));
  const chances = 2 / (1 + Math.exp(-0.00368208 * cp)) - 1;
  return 50 + 50 * chances;
}

/** Compact label for the bar, e.g. "+0.4" or "−M3". */
export function evalShort(evaluation: WhiteEval): string {
  if (evaluation.mate !== null) {
    const n = Math.abs(evaluation.mate);
    if (n === 0) return "mate";
    return evaluation.mate > 0 ? `+M${n}` : `−M${n}`;
  }
  if (evaluation.cp === null) return "…";
  const pawns = evaluation.cp / 100;
  const sign = pawns > 0 ? "+" : pawns < 0 ? "−" : "";
  return `${sign}${Math.abs(pawns).toFixed(1)}`;
}

/** One sentence in plain language, always from White's point of view. */
export function evalSentence(evaluation: WhiteEval): string {
  if (evaluation.mate !== null) {
    const n = Math.abs(evaluation.mate);
    if (evaluation.mate > 0) return n === 1 ? "White has mate in one." : `White has a forced mate in ${n}.`;
    if (evaluation.mate < 0) return n === 1 ? "Black has mate in one." : `Black has a forced mate in ${n}.`;
    return "The position is checkmate.";
  }
  if (evaluation.cp === null) return "Evaluating the position…";
  const pawns = evaluation.cp / 100;
  const side = pawns > 0.15 ? "White" : pawns < -0.15 ? "Black" : null;
  const abs = Math.abs(pawns);
  if (!side) return "The position is about equal.";
  if (abs < 0.8) return `${side} is a little better.`;
  if (abs < 2) return `${side} is better.`;
  return `${side} is winning.`;
}
