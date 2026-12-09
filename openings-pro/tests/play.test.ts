import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import {
  describeGame,
  fenStartPly,
  sanForUci,
  START_FEN,
  toPgn,
} from "@/lib/chess-utils";
import {
  createPlay,
  isPlayerTurn,
  playComputerMove,
  playUrl,
  playUserMove,
  readPlaySetup,
  resultText,
  undoForPlayer,
} from "@/lib/play";

describe("describeGame", () => {
  it("reads check, checkmate and the winner from chess.js", () => {
    const chess = new Chess();
    chess.move("e4");
    chess.move("f6");
    chess.move("Qh5");
    expect(describeGame(chess)).toMatchObject({ inCheck: true, checkmate: false, over: false, winner: null });

    const mate = new Chess();
    for (const san of ["f3", "e5", "g4", "Qh4"]) mate.move(san);
    const facts = describeGame(mate);
    expect(facts.checkmate).toBe(true);
    expect(facts.winner).toBe("black");
    expect(facts.over).toBe(true);
    expect(mate.isCheckmate()).toBe(true);
  });

  it("recognises stalemate, insufficient material, repetition and the fifty-move rule", () => {
    const stalemate = new Chess("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
    expect(describeGame(stalemate).stalemate).toBe(true);
    expect(stalemate.isStalemate()).toBe(true);

    const bareKings = new Chess("8/8/8/8/8/4k3/8/4K3 w - - 0 40");
    expect(describeGame(bareKings).insufficient).toBe(true);

    const fifty = new Chess("8/8/8/8/8/4k3/8/4K3 w - - 100 80");
    expect(describeGame(fifty).fiftyMove).toBe(true);
    expect(fifty.isDraw()).toBe(true);

    const repeat = new Chess();
    for (const san of ["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8"]) repeat.move(san);
    expect(describeGame(repeat).threefold).toBe(true);
    expect(repeat.isThreefoldRepetition()).toBe(true);
  });
});

describe("PGN and UCI", () => {
  it("writes a PGN and keeps a custom start position in the tags", () => {
    expect(toPgn(START_FEN, ["e4", "e5", "Nf3"])).toContain("1. e4 e5 2. Nf3");
    const fromItalian = new Chess();
    fromItalian.move("e4");
    fromItalian.move("e5");
    const pgn = toPgn(fromItalian.fen(), ["Nf3", "Nc6"]);
    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain("2. Nf3 Nc6");
  });

  it("turns a UCI move into SAN, including promotion, and rejects illegal moves", () => {
    expect(sanForUci(START_FEN, "e2e4")).toBe("e4");
    expect(sanForUci(START_FEN, "e2e5")).toBeNull();
    const ready = new Chess("8/P7/8/8/8/8/8/4K1k1 w - - 0 1").fen();
    expect(sanForUci(ready, "a7a8q")).toBe("a8=Q");
    expect(sanForUci(ready, "a7a8n")).toBe("a8=N");
  });

  it("counts the ply of a position that does not start at move 1", () => {
    expect(fenStartPly(START_FEN)).toBe(0);
    const afterE4 = new Chess();
    afterE4.move("e4");
    expect(fenStartPly(afterE4.fen())).toBe(1);
  });
});

describe("play vs computer", () => {
  it("accepts only legal moves on the side to move", () => {
    const start = createPlay();
    expect(isPlayerTurn(start)).toBe(true);
    expect(playUserMove(start, { from: "e2", to: "e5" }).ok).toBe(false);
    expect(playComputerMove(start, "e7e5").ok).toBe(false);

    const played = playUserMove(start, { from: "e2", to: "e4" });
    expect(played.ok).toBe(true);
    expect(played.state.sans).toEqual(["e4"]);
    expect(played.state.fen.split(" ")[1]).toBe("b");
    expect(isPlayerTurn(played.state)).toBe(false);

    const reply = playComputerMove(played.state, "e7e5");
    expect(reply.ok).toBe(true);
    expect(reply.state.last).toMatchObject({ san: "e5", from: "e7", to: "e5", color: "b" });
    expect(isPlayerTurn(reply.state)).toBe(true);
  });

  it("lets Black wait for White's first move", () => {
    const start = createPlay(START_FEN, "black");
    expect(isPlayerTurn(start)).toBe(false);
    expect(resultText(start)).toBe("Computer is thinking…");
    const reply = playComputerMove(start, "e2e4");
    expect(reply.ok).toBe(true);
    expect(isPlayerTurn(reply.state)).toBe(true);
    expect(resultText(reply.state)).toBe("Your move.");
  });

  it("ends the game on checkmate and will not play on", () => {
    let state = createPlay();
    state = playUserMove(state, { from: "f2", to: "f3" }).state;
    state = playComputerMove(state, "e7e5").state;
    state = playUserMove(state, { from: "g2", to: "g4" }).state;
    state = playComputerMove(state, "d8h4").state;
    expect(state.facts.checkmate).toBe(true);
    expect(resultText(state)).toBe("Checkmate — the computer wins.");
    expect(playUserMove(state, { from: "e2", to: "e4" }).ok).toBe(false);
    expect(playComputerMove(state, "e2e4").ok).toBe(false);
  });

  it("undoes the computer's reply and your move together", () => {
    let state = createPlay();
    state = playUserMove(state, { from: "e2", to: "e4" }).state;
    state = undoForPlayer(state);
    expect(state.sans).toEqual([]);

    state = playUserMove(state, { from: "e2", to: "e4" }).state;
    state = playComputerMove(state, "e7e5").state;
    state = undoForPlayer(state);
    expect(state.sans).toEqual([]);
    expect(state.fen).toBe(START_FEN);
  });

  it("reads a position from the play page URL", () => {
    const opening = readPlaySetup(new URLSearchParams("opening=caro-kann"));
    expect(opening).toMatchObject({ player: "black", fen: START_FEN, openingId: "caro-kann" });
    expect(opening.name).toMatch(/Caro-Kann/);

    const forcedSide = readPlaySetup(new URLSearchParams("opening=caro-kann&side=white"));
    expect(forcedSide.player).toBe("white");

    const afterE4 = new Chess();
    afterE4.move("e4");
    const custom = readPlaySetup(new URLSearchParams({ fen: afterE4.fen(), side: "black", name: "Italian Game" }));
    expect(custom.fen).toBe(afterE4.fen());
    expect(custom.player).toBe("black");
    expect(custom.name).toBe("Italian Game");

    const broken = readPlaySetup(new URLSearchParams("fen=not-a-position"));
    expect(broken.fen).toBe(START_FEN);

    expect(playUrl({ fen: START_FEN, side: "white", name: "Italian Game", openingId: "italian-game" })).toContain(
      "opening=italian-game",
    );
  });
});
