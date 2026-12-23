import { emptyButtons } from '../src/game/types';
import type { Button, EnemySpawn, LevelData, PlayerCommand, Tuple3 } from '../src/game/types';
import { World } from '../src/game/world';

const far = { min: [-50, -5, -50] as Tuple3, max: [50, 20, 50] as Tuple3 };

/** A bare room for testing one mechanic at a time. */
export function arena(enemies: EnemySpawn[] = [], extra: Partial<LevelData> = {}): World {
  const level: LevelData = {
    id: 'test', name: 'TEST', spawn: [0, 0, 0], killY: -20, parSeconds: 60,
    solids: [{ min: [-20, -1, -20], max: [20, 0, 20] }],
    ladders: [], props: [], weapons: [], pickups: [], swings: [], gates: [],
    encounters: enemies.length ? [{ id: 'e', trigger: far, area: far, waves: [enemies], attackers: 1 }] : [],
    checkpoints: [{ id: 'start', name: 'START', pos: [0, 0, 0], r: 1, cleared: 0 }],
    cameras: [], hints: [], decor: [],
    exit: { min: [900, 0, 900], max: [901, 1, 901], needs: 'e' }, goldPos: [900, 0, 900],
    ...extra,
  };
  return new World(level, 5);
}

export function cmd(o: { mx?: number; mz?: number; press?: Button[]; hold?: Button[] } = {}): PlayerCommand {
  const held = emptyButtons();
  const pressed = emptyButtons();
  for (const b of o.press ?? []) held[b] = pressed[b] = true;
  for (const b of o.hold ?? []) held[b] = true;
  return { mx: o.mx ?? 0, mz: o.mz ?? 0, up: -(o.mz ?? 0), held, pressed };
}
