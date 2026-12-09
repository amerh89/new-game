import { Chess } from "chess.js";
import { getCurated } from "./curated";
import {
  describeGame,
  fenStartPly,
  START_FEN,
  toPgn,
  uciToInput,
  type GameFacts,
  type MoveInput,
} from "./chess-utils";
import type { Side } from "./types";

export interface PlayMove {
  from: string;
  to: string;
  san: string;
  color: "w" | "b";
}

/** A game against the computer. Every change is replayed with chess.js. */
export interface PlayState {
  startFen: string;
  player: Side;
  sans: string[];
  fen: string;
  last: PlayMove | null;
  facts: GameFacts;
}

export interface PlaySetup {
  fen: string;
  player: Side;
  name: string;
  openingId: string | null;
}

function load(startFen: string, sans: string[]): Chess {
  const chess = new Chess(startFen);
  for (const san of sans) chess.move(san);
  return chess;
}

function snapshot(startFen: string, player: Side, chess: Chess): PlayState {
  const verbose = chess.history({ verbose: true });
  const last = verbose[verbose.length - 1];
  return {
    startFen,
    player,
    sans: verbose.map((move) => move.san),
    fen: chess.fen(),
    last: last ? { from: last.from, to: last.to, san: last.san, color: last.color } : null,
    facts: describeGame(chess),
  };
}

export function createPlay(startFen: string = START_FEN, player: Side = "white"): PlayState {
  const chess = new Chess(startFen);
  return snapshot(chess.fen(), player, chess);
}

export function isPlayerTurn(state: PlayState): boolean {
  if (state.facts.over) return false;
  return (state.facts.turn === "w") === (state.player === "white");
}

function apply(state: PlayState, move: string | MoveInput): { state: PlayState; ok: boolean } {
  if (state.facts.over) return { state, ok: false };
  const chess = load(state.startFen, state.sans);
  try {
    chess.move(move);
  } catch {
    return { state, ok: false };
  }
  return { state: snapshot(state.startFen, state.player, chess), ok: true };
}

/** Your move. Rejected when it is not your turn or chess.js says it is illegal. */
export function playUserMove(state: PlayState, input: MoveInput): { state: PlayState; ok: boolean } {
  if (!isPlayerTurn(state)) return { state, ok: false };
  return apply(state, { from: input.from, to: input.to, promotion: input.promotion });
}

/** The computer's UCI move. Rejected on your turn, or when the move is illegal. */
export function playComputerMove(state: PlayState, uci: string): { state: PlayState; ok: boolean } {
  if (state.facts.over || isPlayerTurn(state)) return { state, ok: false };
  return apply(state, uciToInput(uci));
}

/**
 * Take back the last decision. If the computer has already replied, both
 * that reply and your move come off. If you have just moved, only your move does.
 */
export function undoForPlayer(state: PlayState): PlayState {
  if (state.sans.length === 0) return state;
  const playerJustMoved = !state.facts.over && !isPlayerTurn(state);
  const lastWasPlayer = state.last?.color === (state.player === "white" ? "w" : "b");
  let drops = 1;
  if (state.facts.over) drops = lastWasPlayer ? 1 : Math.min(2, state.sans.length);
  else if (!playerJustMoved) drops = Math.min(2, state.sans.length);
  return snapshot(state.startFen, state.player, load(state.startFen, state.sans.slice(0, -drops)));
}

export function pgnOf(state: PlayState): string {
  return toPgn(state.startFen, state.sans);
}

export function playStartPly(state: PlayState): number {
  return fenStartPly(state.startFen);
}

/** Plain-language status for the board. */
export function resultText(state: PlayState): string {
  const facts = state.facts;
  if (facts.checkmate) {
    return facts.winner === state.player ? "Checkmate — you win." : "Checkmate — the computer wins.";
  }
  if (facts.stalemate) return "Stalemate. Nobody can move, so the game is a draw.";
  if (facts.threefold) return "Draw by threefold repetition.";
  if (facts.fiftyMove) return "Draw by the fifty-move rule.";
  if (facts.insufficient) return "Draw — there is not enough material to force checkmate.";
  if (facts.draw) return "The game is a draw.";
  if (facts.inCheck) return isPlayerTurn(state) ? "You are in check." : "The computer is in check.";
  return isPlayerTurn(state) ? "Your move." : "Computer is thinking…";
}

/** Reads /play query params. An unusable FEN falls back to the starting position. */
export function readPlaySetup(params: URLSearchParams): PlaySetup {
  const openingId = params.get("opening");
  const opening = openingId ? getCurated(openingId) : undefined;
  const side = params.get("side");
  const player: Side = side === "white" || side === "black" ? side : (opening?.side ?? "white");
  const name = params.get("name")?.trim() || opening?.name || "Starting position";
  const fenParam = params.get("fen");
  if (fenParam) {
    try {
      const chess = new Chess(fenParam);
      return { fen: chess.fen(), player, name, openingId: opening?.id ?? null };
    } catch {
      // Fall through to the starting position.
    }
  }
  return { fen: START_FEN, player, name, openingId: opening?.id ?? null };
}

export function playUrl(options: { fen: string; side: Side; name: string; openingId?: string }): string {
  const query = new URLSearchParams({
    fen: options.fen,
    side: options.side,
    name: options.name,
  });
  if (options.openingId) query.set("opening", options.openingId);
  return `/play?${query.toString()}`;
}
