"use client";

import { useState } from "react";
import { Cpu } from "lucide-react";
import { EvalBar } from "@/components/board/eval-bar";
import type { BoardArrow } from "@/components/board/chess-board";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useEngineSearch, type EngineView } from "@/hooks/use-engine";
import { sanForUci } from "@/lib/chess-utils";
import { evalSentence, evalShort, scoreToWhite, whiteWinPercent, type WhiteEval } from "@/lib/engine/eval";
import { ANALYSIS } from "@/lib/engine/levels";
import { uciSquares } from "@/lib/engine/uci";
import { STOCKFISH_LICENSE, STOCKFISH_VERSION } from "@/lib/engine/version";
import type { Side } from "@/lib/types";

function turnOf(fen: string): "w" | "b" {
  return fen.split(" ")[1] === "b" ? "b" : "w";
}

export function EngineDetails({
  phase,
  error,
  evaluation,
  depth,
  bestSan,
  showMove,
  onShowMove,
  autoShow,
}: {
  phase: EngineView["phase"];
  error: string | null;
  evaluation: WhiteEval | null;
  depth: number | null;
  bestSan: string | null;
  showMove: boolean;
  onShowMove?: () => void;
  /** In study, the best move is part of the analysis. In training it stays hidden until asked. */
  autoShow: boolean;
}) {
  return (
    <div className="mt-3">
      {phase === "error" && <p className="text-sm text-danger">{error ?? "The engine stopped."}</p>}
      {phase === "loading" && <p className="text-sm text-muted">Loading Stockfish…</p>}
      {(phase === "searching" || phase === "done") && !evaluation && (
        <p className="text-sm text-muted">Evaluating the position…</p>
      )}
      {evaluation && (
        <>
          <p className="text-2xl font-bold tabular-nums" data-testid="engine-score">
            {evalShort(evaluation)}
          </p>
          <p className="mt-1 text-sm leading-relaxed">{evalSentence(evaluation)}</p>
          {depth !== null && <p className="mt-1 text-xs text-muted">Depth {depth}</p>}
          {autoShow || showMove ? (
            bestSan && (
              <p className="mt-2 text-sm" data-testid="engine-best">
                Engine move: <span className="font-mono font-bold text-primary">{bestSan}</span>
              </p>
            )
          ) : (
            <Button variant="secondary" className="mt-3" onClick={onShowMove} data-testid="show-engine-move">
              Show engine move
            </Button>
          )}
        </>
      )}
      <p className="mt-3 text-[11px] leading-relaxed text-muted">
        Stockfish {STOCKFISH_VERSION} lite · {STOCKFISH_LICENSE}. The book move in a lesson can differ from the
        engine. The purple arrow is Stockfish.
      </p>
    </div>
  );
}

/**
 * Optional Stockfish panel. The engine stays unloaded until the switch is on,
 * so the first page load does not download it.
 */
export function EngineAssist({
  fen,
  mode,
  orientation,
  children,
}: {
  fen: string;
  mode: "study" | "train";
  orientation: Side;
  children: (assist: {
    arrows: BoardArrow[];
    evalBar: React.ReactNode;
    panel: React.ReactNode;
  }) => React.ReactNode;
}) {
  const [enabled, setEnabled] = useState(false);
  const [revealedFen, setRevealedFen] = useState<string | null>(null);
  const view = useEngineSearch(enabled ? fen : null, ANALYSIS);
  const live = enabled && view.forFen === fen;
  const evaluation = live && view.score ? scoreToWhite(view.score, turnOf(fen)) : null;
  const showMove = mode === "study" ? live : revealedFen === fen && live;
  const bestUci = live ? (view.pv[0] ?? null) : null;
  const squares = showMove && bestUci ? uciSquares(bestUci) : null;
  const arrows: BoardArrow[] = squares ? [{ from: squares.from, to: squares.to, tone: "engine" }] : [];

  const evalBar = evaluation ? (
    <EvalBar
      whitePercent={whiteWinPercent(evaluation)}
      shortLabel={evalShort(evaluation)}
      label={evalSentence(evaluation)}
      orientation={orientation}
    />
  ) : null;

  const panel = (
    <Card className="p-4" data-testid="engine-panel">
      <div className="flex items-center gap-3">
        <Cpu className="size-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight">Engine</p>
          <p className="text-xs text-muted">
            {mode === "study" ? "Evaluation and best move for this position" : "Check the position with Stockfish"}
          </p>
        </div>
        <Switch
          checked={enabled}
          onCheckedChange={setEnabled}
          aria-label="Engine evaluation"
          data-testid="engine-toggle"
        />
      </div>
      {enabled && (
        <EngineDetails
          phase={live ? view.phase : "loading"}
          error={view.error}
          evaluation={evaluation}
          depth={live ? view.depth : null}
          bestSan={bestUci ? sanForUci(fen, bestUci) : null}
          showMove={revealedFen === fen}
          onShowMove={() => setRevealedFen(fen)}
          autoShow={mode === "study"}
        />
      )}
    </Card>
  );

  return children({ arrows, evalBar, panel });
}
