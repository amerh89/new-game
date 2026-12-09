import { describe, expect, it } from "vitest";
import { evalSentence, evalShort, scoreToWhite, whiteWinPercent } from "@/lib/engine/eval";
import { ANALYSIS, LEVELS, levelById } from "@/lib/engine/levels";
import { parseEngineMessage, uciSquares } from "@/lib/engine/uci";

const INFO =
  "info depth 11 seldepth 14 multipv 1 score cp -38 nodes 16324 nps 544133 hashfull 7 time 30 pv e7e5 g1f3 b8c6 f1c4 g8f6 e1g1 f8e7 f1e1";

describe("UCI parsing", () => {
  it("reads a scored principal variation", () => {
    const message = parseEngineMessage(INFO);
    expect(message).toEqual({
      kind: "info",
      line: {
        depth: 11,
        multipv: 1,
        score: { type: "cp", value: -38 },
        pv: ["e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "e1g1", "f8e7", "f1e1"],
      },
    });
  });

  it("reads bestmove, including a promotion and no move", () => {
    expect(parseEngineMessage("bestmove e7e5 ponder g1f3")).toEqual({
      kind: "bestmove",
      move: "e7e5",
      ponder: "g1f3",
    });
    expect(parseEngineMessage("bestmove e7e8q")).toMatchObject({ kind: "bestmove", move: "e7e8q" });
    expect(parseEngineMessage("bestmove (none)")).toEqual({ kind: "bestmove", move: null, ponder: null });
  });

  it("ignores bounds, chatter and download progress", () => {
    expect(parseEngineMessage("info depth 8 score cp 12 upperbound pv e2e4")).toEqual({ kind: "other" });
    expect(parseEngineMessage("uciok")).toEqual({ kind: "uciok" });
    expect(parseEngineMessage("readyok")).toEqual({ kind: "readyok" });
    expect(parseEngineMessage({ percent: 0.4 })).toEqual({ kind: "other" });
  });

  it("splits a UCI move into squares", () => {
    expect(uciSquares("e2e4")).toEqual({ from: "e2", to: "e4", promotion: undefined });
    expect(uciSquares("a7a8q")).toEqual({ from: "a7", to: "a8", promotion: "q" });
    expect(uciSquares("e2")).toBeNull();
    expect(uciSquares("(none)")).toBeNull();
  });
});

describe("evaluation display", () => {
  it("flips the score so it is always from White's side", () => {
    expect(scoreToWhite({ type: "cp", value: -38 }, "b")).toEqual({ cp: 38, mate: null });
    expect(scoreToWhite({ type: "cp", value: 20 }, "w")).toEqual({ cp: 20, mate: null });
    expect(scoreToWhite({ type: "mate", value: 3 }, "w")).toEqual({ cp: null, mate: 3 });
    expect(scoreToWhite({ type: "mate", value: 2 }, "b")).toEqual({ cp: null, mate: -2 });
    expect(scoreToWhite({ type: "mate", value: -1 }, "w")).toEqual({ cp: null, mate: -1 });
  });

  it("describes the position in plain language", () => {
    const equal = scoreToWhite({ type: "cp", value: 0 }, "w");
    expect(whiteWinPercent(equal)).toBe(50);
    expect(evalSentence(equal)).toBe("The position is about equal.");
    expect(evalShort(scoreToWhite({ type: "cp", value: 38 }, "w"))).toBe("+0.4");

    const whiteMate = scoreToWhite({ type: "mate", value: 3 }, "w");
    expect(whiteWinPercent(whiteMate)).toBe(100);
    expect(evalSentence(whiteMate)).toBe("White has a forced mate in 3.");
    expect(evalShort(whiteMate)).toBe("+M3");

    const blackBetter = scoreToWhite({ type: "cp", value: -150 }, "w");
    expect(evalSentence(blackBetter)).toBe("Black is better.");
    expect(whiteWinPercent(blackBetter)).toBeLessThan(50);
  });
});

describe("difficulty levels", () => {
  it("keeps every level inside Stockfish's skill range and gets stronger in order", () => {
    const skills = LEVELS.map((level) => level.skill);
    expect(skills).toEqual([...skills].sort((a, b) => a - b));
    expect(new Set(LEVELS.map((level) => level.id)).size).toBe(LEVELS.length);
    for (const level of LEVELS) {
      expect(level.skill).toBeGreaterThanOrEqual(0);
      expect(level.skill).toBeLessThanOrEqual(20);
      expect(level.depth).toBeGreaterThan(0);
      expect(level.movetime).toBeGreaterThan(0);
    }
    expect(ANALYSIS.skill).toBe(20);
    expect(levelById("beginner").depth).toBeLessThan(levelById("strong").depth);
    expect(levelById("missing").id).toBe("casual");
  });
});
