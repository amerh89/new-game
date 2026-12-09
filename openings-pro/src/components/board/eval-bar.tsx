import type { ReactNode } from "react";
import type { Side } from "@/lib/types";

/**
 * White's share of the position, drawn so the side at the bottom of the board
 * grows upward when it is better.
 */
export function EvalBar({
  whitePercent,
  label,
  shortLabel,
  orientation,
}: {
  whitePercent: number;
  /** Full sentence for screen readers. */
  label: string;
  shortLabel: string;
  orientation: Side;
}) {
  const white = Math.max(0, Math.min(100, whitePercent));
  const black = 100 - white;
  const whiteOnBottom = orientation === "white";
  return (
    <div
      className="flex w-9 shrink-0 flex-col items-center gap-1"
      data-testid="eval-bar"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(white)}
      aria-valuetext={label}
    >
      <span className="text-[10px] font-bold leading-none tabular-nums">{shortLabel}</span>
      <div className="flex min-h-0 w-2.5 flex-1 flex-col overflow-hidden rounded-full ring-1 ring-border">
        <div
          className={whiteOnBottom ? "bg-neutral-800" : "bg-neutral-100"}
          style={{ height: `${whiteOnBottom ? black : white}%` }}
        />
        <div
          className={whiteOnBottom ? "bg-neutral-100" : "bg-neutral-800"}
          style={{ height: `${whiteOnBottom ? white : black}%` }}
        />
      </div>
    </div>
  );
}

/** Puts the evaluation bar beside the board, and leaves the board alone when there is no score yet. */
export function BoardRow({ evalBar, children }: { evalBar: ReactNode; children: ReactNode }) {
  if (!evalBar) return <>{children}</>;
  return (
    <div className="mx-auto flex w-full max-w-[560px] items-stretch gap-1.5">
      {evalBar}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
