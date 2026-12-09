"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ComputerGame } from "@/components/play/computer-game";
import { readPlaySetup } from "@/lib/play";

function Play() {
  const params = useSearchParams();
  const setup = readPlaySetup(params);
  return <ComputerGame key={`${setup.fen}|${setup.player}|${setup.openingId ?? ""}|${setup.name}`} setup={setup} />;
}

export default function PlayPage() {
  return (
    <Suspense fallback={<div className="bleed mt-16 aspect-square animate-pulse bg-surface sm:mx-0 sm:max-w-[560px] sm:rounded-2xl" />}>
      <Play />
    </Suspense>
  );
}
