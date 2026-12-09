/** One scored line from a Stockfish `info` message. Score is from the side to move. */
export interface EngineLine {
  depth: number;
  multipv: number;
  score: { type: "cp" | "mate"; value: number };
  pv: string[];
}

export type EngineMessage =
  | { kind: "info"; line: EngineLine }
  | { kind: "bestmove"; move: string | null; ponder: string | null }
  | { kind: "uciok" }
  | { kind: "readyok" }
  | { kind: "other" };

const UCI_MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

/** Squares (and promotion) from a UCI move such as "e7e8q". Null when it is not a move. */
export function uciSquares(uci: string): { from: string; to: string; promotion?: string } | null {
  if (!UCI_MOVE.test(uci)) return null;
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? uci[4] : undefined,
  };
}

function parseInfo(line: string): EngineLine | null {
  if (!line.startsWith("info ") || !line.includes(" pv ")) return null;
  // A bound is not a finished evaluation. Skip it so the bar does not flicker.
  if (/\b(?:upper|lower)bound\b/.test(line)) return null;
  const depth = Number(/ depth (\d+)/.exec(line)?.[1]);
  const multipv = Number(/ multipv (\d+)/.exec(line)?.[1] ?? "1");
  const score = / score (cp|mate) (-?\d+)/.exec(line);
  const pv = / pv ([a-h1-8nbrq\s]+)$/.exec(line);
  if (!depth || !score || !pv) return null;
  const moves = pv[1].trim().split(/\s+/).filter((move) => UCI_MOVE.test(move));
  if (moves.length === 0) return null;
  return {
    depth,
    multipv: Number.isFinite(multipv) && multipv > 0 ? multipv : 1,
    score: { type: score[1] as "cp" | "mate", value: Number(score[2]) },
    pv: moves,
  };
}

/** Turns one worker message into a small tagged object. Ignores download-progress objects. */
export function parseEngineMessage(data: unknown): EngineMessage {
  if (typeof data !== "string") return { kind: "other" };
  const line = data.trim();
  if (line === "uciok") return { kind: "uciok" };
  if (line === "readyok") return { kind: "readyok" };
  if (line.startsWith("bestmove ")) {
    const match = /^bestmove\s+(\S+)(?:\s+ponder\s+(\S+))?/.exec(line);
    if (!match) return { kind: "other" };
    const move = match[1] === "(none)" || !UCI_MOVE.test(match[1]) ? null : match[1];
    const ponder = match[2] && UCI_MOVE.test(match[2]) ? match[2] : null;
    return { kind: "bestmove", move, ponder };
  }
  const info = parseInfo(line);
  if (info) return { kind: "info", line: info };
  return { kind: "other" };
}
