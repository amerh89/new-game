import { ENGINE_WORKER_URL } from "./version";
import { parseEngineMessage, type EngineLine, type EngineMessage } from "./uci";

/**
 * One Stockfish 19 lite worker.
 *
 * The single-threaded build needs no cross-origin isolation, so it runs inside
 * the normal Next.js app and the service worker. The wasm file is fetched by
 * the worker itself, from the same folder as the script, the first time a
 * search starts — it is not part of the page bundle.
 */

export interface SearchRequest {
  fen: string;
  skill: number;
  depth: number;
  movetime: number;
  multipv: number;
  signal: AbortSignal;
  onInfo?: (line: EngineLine) => void;
}

interface Waiter {
  match: (message: EngineMessage) => boolean;
  resolve: (message: EngineMessage) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const LOAD_MS = 45_000;
const READY_MS = 15_000;
const SEARCH_MS = 20_000;

class StockfishClient {
  private worker: Worker;
  private listeners = new Set<(message: EngineMessage) => void>();
  private waiters: Waiter[] = [];
  private tail: Promise<void> = Promise.resolve();
  private searching = false;
  private failed: Error | null = null;
  private dead = false;

  private constructor(worker: Worker) {
    this.worker = worker;
    worker.onmessage = (event: MessageEvent) => {
      const message = parseEngineMessage(event.data);
      this.waiters = this.waiters.filter((waiter) => {
        if (!waiter.match(message)) return true;
        clearTimeout(waiter.timer);
        waiter.resolve(message);
        return false;
      });
      for (const listener of this.listeners) listener(message);
    };
    worker.onerror = () => {
      this.fail(new Error("Stockfish failed to load. This browser may be blocking WebAssembly."));
    };
  }

  static async boot(): Promise<StockfishClient> {
    const worker = new Worker(ENGINE_WORKER_URL);
    const client = new StockfishClient(worker);
    try {
      await client.waitFor((message) => message.kind === "uciok", () => client.send("uci"), LOAD_MS);
      await client.waitFor((message) => message.kind === "readyok", () => client.send("isready"), READY_MS);
      return client;
    } catch (error) {
      client.dispose();
      throw error;
    }
  }

  /** Runs one search. Calls are queued so two boards never talk over each other. */
  search(request: SearchRequest): Promise<{ bestMove: string | null } | null> {
    const job = this.tail.then(() => this.run(request));
    this.tail = job.then(
      () => undefined,
      () => undefined,
    );
    return job;
  }

  dispose() {
    if (this.dead) return;
    this.dead = true;
    this.fail(new Error("Stockfish stopped."));
    try {
      this.worker.postMessage("quit");
    } catch {
      // The worker may already be gone.
    }
    this.worker.terminate();
  }

  private fail(error: Error) {
    if (this.failed) return;
    this.failed = error;
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    this.waiters = [];
  }

  private send(command: string) {
    this.worker.postMessage(command);
  }

  private waitFor(
    match: (message: EngineMessage) => boolean,
    send: () => void,
    ms: number,
  ): Promise<EngineMessage> {
    if (this.failed) return Promise.reject(this.failed);
    return new Promise((resolve, reject) => {
      const waiter: Waiter = {
        match,
        resolve,
        reject,
        timer: setTimeout(() => {
          this.waiters = this.waiters.filter((item) => item !== waiter);
          reject(new Error("Stockfish stopped responding."));
        }, ms),
      };
      this.waiters.push(waiter);
      send();
    });
  }

  private async run(request: SearchRequest): Promise<{ bestMove: string | null } | null> {
    if (this.dead || this.failed) throw this.failed ?? new Error("Stockfish is not running.");
    if (request.signal.aborted) return null;
    if (/[\n\r]/.test(request.fen)) throw new Error("That position could not be read.");

    const skill = Math.max(0, Math.min(20, Math.round(request.skill)));
    const multipv = Math.max(1, Math.round(request.multipv));
    const depth = Math.max(1, Math.round(request.depth));
    const movetime = Math.max(50, Math.round(request.movetime));

    this.send(`setoption name Skill Level value ${skill}`);
    this.send(`setoption name MultiPV value ${multipv}`);
    await this.waitFor((message) => message.kind === "readyok", () => this.send("isready"), READY_MS);
    if (request.signal.aborted) return null;

    this.searching = true;
    const onAbort = () => {
      if (this.searching) this.send("stop");
    };
    request.signal.addEventListener("abort", onAbort);
    const pending = this.collect(request);
    this.send(`position fen ${request.fen}`);
    this.send(`go depth ${depth} movetime ${movetime}`);
    try {
      return await pending;
    } finally {
      request.signal.removeEventListener("abort", onAbort);
      this.searching = false;
    }
  }

  private collect(request: SearchRequest): Promise<{ bestMove: string | null }> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (result: { bestMove: string | null } | null, error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearTimeout(kill);
        this.listeners.delete(onMessage);
        if (error) reject(error);
        else resolve(result ?? { bestMove: null });
      };
      // `stop` must be answered with bestmove before the next search, or Stockfish
      // ignores the next `go`. The second timer only fires if that answer never comes.
      const timer = setTimeout(() => this.send("stop"), SEARCH_MS);
      const kill = setTimeout(() => finish(null, new Error("Stockfish took too long.")), SEARCH_MS + 5000);
      const onMessage = (message: EngineMessage) => {
        if (message.kind === "info" && message.line.multipv === 1) request.onInfo?.(message.line);
        if (message.kind === "bestmove") finish({ bestMove: message.move });
      };
      this.listeners.add(onMessage);
    });
  }
}

let singleton: Promise<StockfishClient> | null = null;

export function getStockfish(): Promise<StockfishClient> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Stockfish only runs in the browser."));
  }
  if (!singleton) {
    singleton = StockfishClient.boot().catch((error) => {
      singleton = null;
      throw error;
    });
  }
  return singleton;
}

export function resetStockfish() {
  const current = singleton;
  singleton = null;
  void current?.then((client) => client.dispose()).catch(() => undefined);
}
