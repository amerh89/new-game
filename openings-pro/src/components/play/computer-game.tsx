"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCcw, RotateCcw, Swords, Undo2 } from "lucide-react";
import { BoardRow, EvalBar } from "@/components/board/eval-bar";
import { ChessBoard, type BoardArrow } from "@/components/board/chess-board";
import { MoveList } from "@/components/board/move-list";
import { EngineDetails } from "@/components/engine/engine-panel";
import { TrainerHeader } from "@/components/trainer-frame";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useEngineSearch } from "@/hooks/use-engine";
import { getCurated, getCuratedOpenings, GROUP_LABELS } from "@/lib/curated";
import { sanForUci, START_FEN, tryMove, uciToInput, type MoveInput } from "@/lib/chess-utils";
import { evalSentence, evalShort, scoreToWhite, whiteWinPercent } from "@/lib/engine/eval";
import { ANALYSIS, LEVELS, levelById, type LevelId } from "@/lib/engine/levels";
import { uciSquares } from "@/lib/engine/uci";
import { STOCKFISH_LICENSE, STOCKFISH_VERSION } from "@/lib/engine/version";
import {
  createPlay,
  isPlayerTurn,
  playComputerMove,
  playStartPly,
  playUserMove,
  resultText,
  undoForPlayer,
  type PlaySetup,
  type PlayState,
} from "@/lib/play";
import { playMoveSound } from "@/lib/sound";
import type { Side } from "@/lib/types";
import { cn } from "@/lib/utils";

const GROUPS = ["white", "black-e4", "black-d4", "recognize"] as const;
const REPLY_PAUSE_MS = 220;

function turnOf(fen: string): "w" | "b" {
  return fen.split(" ")[1] === "b" ? "b" : "w";
}

export function ComputerGame({ setup: initial }: { setup: PlaySetup }) {
  const [setup, setSetup] = useState(initial);
  const [game, setGame] = useState<PlayState>(() => createPlay(initial.fen, initial.player));
  const [levelId, setLevelId] = useState<LevelId>("casual");
  const [showEval, setShowEval] = useState(false);
  const [revealedFen, setRevealedFen] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<Side>(initial.player);
  const [problem, setProblem] = useState<string | null>(null);
  const handled = useRef("");

  const level = levelById(levelId);
  const yourTurn = isPlayerTurn(game);
  const thinking = !game.facts.over && !yourTurn;
  const search = thinking ? level : showEval && !game.facts.over ? ANALYSIS : null;
  const view = useEngineSearch(search ? game.fen : null, search ?? ANALYSIS);

  useEffect(() => {
    if (game.facts.over || yourTurn) return;
    if (view.phase !== "done" || view.forFen !== game.fen) return;
    const uci = view.bestMove;
    const key = `${game.fen}:${uci ?? "none"}`;
    if (handled.current === key) return;
    handled.current = key;

    const fromFen = game.fen;
    const timer = window.setTimeout(() => {
      if (!uci) {
        setProblem("The engine had no legal move.");
        return;
      }
      const preview = tryMove(fromFen, uciToInput(uci));
      if (!preview) {
        setProblem("Stockfish suggested a move that is not legal, so it was ignored.");
        return;
      }
      playMoveSound(preview);
      setProblem(null);
      setRevealedFen(null);
      setGame((current) => {
        if (current.fen !== fromFen) return current;
        const result = playComputerMove(current, uci);
        return result.ok ? result.state : current;
      });
    }, REPLY_PAUSE_MS);

    return () => {
      window.clearTimeout(timer);
      if (handled.current === key) handled.current = "";
    };
  }, [game, yourTurn, view.phase, view.forFen, view.bestMove]);

  function restart(next: PlaySetup = setup) {
    handled.current = "";
    setSetup(next);
    setGame(createPlay(next.fen, next.player));
    setOrientation(next.player);
    setRevealedFen(null);
    setProblem(null);
  }

  function onMove(input: MoveInput) {
    const result = playUserMove(game, input);
    if (!result.ok) return false;
    const played = tryMove(game.fen, input);
    if (played) playMoveSound(played);
    setRevealedFen(null);
    setProblem(null);
    setGame(result.state);
    return true;
  }

  const analysisLive = showEval && yourTurn && view.forFen === game.fen;
  const evaluation = analysisLive && view.score ? scoreToWhite(view.score, turnOf(game.fen)) : null;
  const bestUci = analysisLive ? (view.pv[0] ?? null) : null;
  const showArrow = revealedFen === game.fen && Boolean(bestUci);
  const squares = showArrow && bestUci ? uciSquares(bestUci) : null;
  const arrows: BoardArrow[] = squares ? [{ from: squares.from, to: squares.to, tone: "engine" }] : [];
  const openings = getCuratedOpenings();
  const openingValue = setup.fen !== START_FEN ? "custom" : (setup.openingId ?? "");

  return (
    <div className="flex flex-col">
      <TrainerHeader
        title={setup.name}
        subtitle={`You play ${setup.player === "white" ? "White" : "Black"} · ${level.label}`}
        closeHref="/train"
        actions={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Flip board"
            onClick={() => setOrientation((side) => (side === "white" ? "black" : "white"))}
          >
            <RefreshCcw className="size-5" />
          </Button>
        }
      />

      <div className="lg:grid lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)] lg:items-start lg:gap-8">
        <div className="bleed sm:mx-0 lg:sticky lg:top-4">
          <BoardRow
            evalBar={
              evaluation ? (
                <EvalBar
                  whitePercent={whiteWinPercent(evaluation)}
                  shortLabel={evalShort(evaluation)}
                  label={evalSentence(evaluation)}
                  orientation={orientation}
                />
              ) : null
            }
          >
            <ChessBoard
              fen={game.fen}
              orientation={orientation}
              interactive={yourTurn}
              onMove={onMove}
              lastMove={game.last}
              arrows={arrows}
              className={evaluation ? "mx-0 max-w-none" : undefined}
            />
          </BoardRow>
        </div>

        <div className="mt-3 flex min-w-0 flex-col gap-3 lg:mt-0">
          {game.sans.length > 0 && (
            <MoveList sans={game.sans} ply={game.sans.length} startPly={playStartPly(game)} />
          )}

          <Card
            className={cn("p-4", game.facts.over && "card-gradient")}
            data-testid="play-status"
            aria-live="polite"
          >
            <p className="flex items-center gap-2 font-semibold">
              <Swords className="size-5 shrink-0 text-primary" />
              {resultText(game)}
            </p>
            {problem && <p className="mt-2 text-sm text-danger">{problem}</p>}
            {view.phase === "error" && thinking && (
              <p className="mt-2 text-sm text-danger">{view.error ?? "The engine stopped."}</p>
            )}
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold leading-tight">Evaluation</p>
                <p className="text-xs text-muted">Stockfish, shown on your turn</p>
              </div>
              <Switch
                checked={showEval}
                onCheckedChange={setShowEval}
                aria-label="Show evaluation"
                data-testid="play-eval-toggle"
              />
            </div>
            {showEval && yourTurn && (
              <EngineDetails
                phase={analysisLive ? view.phase : "loading"}
                error={view.error}
                evaluation={evaluation}
                depth={analysisLive ? view.depth : null}
                bestSan={bestUci ? sanForUci(game.fen, bestUci) : null}
                showMove={revealedFen === game.fen}
                onShowMove={() => setRevealedFen(game.fen)}
                autoShow={false}
              />
            )}
            {showEval && !yourTurn && !game.facts.over && (
              <p className="mt-3 text-sm text-muted">The evaluation comes back on your turn.</p>
            )}
          </Card>

          <div>
            <p className="mb-2 text-sm font-semibold">Strength</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Computer strength">
              {LEVELS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={item.id === levelId}
                  data-testid={`level-${item.id}`}
                  onClick={() => setLevelId(item.id)}
                  className={cn(
                    "h-11 rounded-xl border px-2 text-sm font-semibold transition-colors",
                    item.id === levelId
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border bg-surface text-muted",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">{level.hint}</p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                handled.current = "";
                setRevealedFen(null);
                setGame(undoForPlayer(game));
              }}
              disabled={game.sans.length === 0}
            >
              <Undo2 className="size-4" /> Undo
            </Button>
            <Button variant="secondary" onClick={() => restart()} data-testid="play-new-game">
              <RotateCcw className="size-4" /> New game
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(["white", "black"] as const).map((side) => (
              <Button
                key={side}
                variant={setup.player === side ? "secondary" : "outline"}
                aria-pressed={setup.player === side}
                onClick={() => restart({ ...setup, player: side })}
              >
                Play {side === "white" ? "White" : "Black"}
              </Button>
            ))}
          </div>

          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            New game from
            <select
              aria-label="New game from"
              className="h-12 w-full rounded-xl border border-border bg-surface px-3 text-base font-normal text-foreground"
              value={openingValue}
              onChange={(event) => {
                const id = event.target.value;
                if (id === "custom") return;
                if (!id) {
                  restart({
                    fen: START_FEN,
                    player: setup.player,
                    name: "Starting position",
                    openingId: null,
                  });
                  return;
                }
                const opening = getCurated(id);
                if (!opening) return;
                restart({ fen: START_FEN, player: opening.side, name: opening.name, openingId: opening.id });
              }}
            >
              {setup.fen !== START_FEN && <option value="custom">This position</option>}
              <option value="">Starting position</option>
              {GROUPS.map((group) => (
                <optgroup key={group} label={GROUP_LABELS[group]}>
                  {openings
                    .filter((opening) => opening.group === group)
                    .map((opening) => (
                      <option key={opening.id} value={opening.id}>
                        {opening.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>

          <p className="text-[11px] leading-relaxed text-muted">
            Computer moves are Stockfish {STOCKFISH_VERSION} lite ({STOCKFISH_LICENSE}). Beginner and Casual limit
            how far it looks, so it leaves real chances.
          </p>
        </div>
      </div>
    </div>
  );
}
