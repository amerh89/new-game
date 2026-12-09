"use client";

import { useEffect, useState } from "react";
import { getStockfish, resetStockfish } from "@/lib/engine/client";
import type { EngineLine } from "@/lib/engine/uci";

export interface EngineSearchOptions {
  skill: number;
  depth: number;
  movetime: number;
  multipv?: number;
}

export interface EngineView {
  phase: "idle" | "loading" | "searching" | "done" | "error";
  /** The FEN this result belongs to. Ignore it when it disagrees with the board. */
  forFen: string | null;
  depth: number | null;
  score: EngineLine["score"] | null;
  pv: string[];
  bestMove: string | null;
  error: string | null;
}

const IDLE: EngineView = {
  phase: "idle",
  forFen: null,
  depth: null,
  score: null,
  pv: [],
  bestMove: null,
  error: null,
};

/**
 * Lazy Stockfish search. Pass `fen` null to stay idle — the wasm file is not
 * downloaded until the first real search.
 */
export function useEngineSearch(fen: string | null, options: EngineSearchOptions): EngineView {
  const { skill, depth, movetime, multipv = 1 } = options;
  const [view, setView] = useState<EngineView>(IDLE);

  useEffect(() => {
    if (!fen) return;
    const controller = new AbortController();

    let finished = false;
    getStockfish()
      .then((engine) => {
        if (controller.signal.aborted) return null;
        return engine.search({
          fen,
          skill,
          depth,
          movetime,
          multipv,
          signal: controller.signal,
          onInfo: (line) => {
            if (finished || controller.signal.aborted) return;
            setView({
              phase: "searching",
              forFen: fen,
              depth: line.depth,
              score: line.score,
              pv: line.pv,
              bestMove: null,
              error: null,
            });
          },
        });
      })
      .then((result) => {
        if (!result || controller.signal.aborted) return;
        finished = true;
        setView((current) => ({
          phase: "done",
          forFen: fen,
          depth: current.forFen === fen ? current.depth : null,
          score: current.forFen === fen ? current.score : null,
          pv: current.forFen === fen ? current.pv : [],
          bestMove: result.bestMove,
          error: null,
        }));
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        resetStockfish();
        const message = error instanceof Error ? error.message : "The engine stopped.";
        setView({
          phase: "error",
          forFen: fen,
          depth: null,
          score: null,
          pv: [],
          bestMove: null,
          error: message,
        });
      });

    return () => controller.abort();
  }, [fen, skill, depth, movetime, multipv]);

  if (!fen) return IDLE;
  // A result for a different position is stale. Show "loading" until the worker reports.
  if (view.forFen !== fen) {
    return { phase: "loading", forFen: fen, depth: null, score: null, pv: [], bestMove: null, error: null };
  }
  return view;
}
