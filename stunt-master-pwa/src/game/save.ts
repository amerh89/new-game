import { betterGrade } from './combat';
import type { Grade } from './types';

export interface Settings {
  render: 'modern' | 'ps1';
  sfx: boolean;
  music: boolean;
}
export interface LevelRecord {
  grade: Grade;
  dragons: number;
  gold: boolean;
  seconds: number;
}
export interface SaveData {
  version: 1;
  /** Raised when a new look becomes the default, so old saves move to it once. */
  look: number;
  settings: Settings;
  records: Record<string, LevelRecord>;
  unlocks: string[];
  cheats: { levelSelect: boolean; allDragons: boolean };
}

const LOOK = 2;
const KEY = 'stunt-master-chinatown';

export const defaultSave = (): SaveData => ({
  version: 1,
  look: LOOK,
  settings: { render: 'modern', sfx: true, music: true },
  records: {},
  unlocks: [],
  cheats: { levelSelect: false, allDragons: false },
});

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** localStorage can be missing or full (private browsing), so failures are harmless. */
export class SaveFile {
  data: SaveData;

  constructor(private readonly store: Store | null) {
    this.data = this.load();
  }

  static browser(): SaveFile {
    let s: Store | null = null;
    try {
      s = window.localStorage;
    } catch {
      s = null;
    }
    return new SaveFile(s);
  }

  private load(): SaveData {
    const d = defaultSave();
    try {
      const raw = this.store?.getItem(KEY);
      if (!raw) return d;
      const p = JSON.parse(raw) as Partial<SaveData>;
      if (p.version !== 1) return d;
      return {
        version: 1,
        look: LOOK,
        settings: { ...d.settings, ...p.settings, ...(p.look === LOOK && p.settings?.render === 'ps1' ? { render: 'ps1' as const } : { render: 'modern' as const }) },
        records: { ...p.records },
        unlocks: Array.isArray(p.unlocks) ? p.unlocks : [],
        cheats: { ...d.cheats, ...p.cheats },
      };
    } catch {
      return d;
    }
  }

  write(): void {
    try {
      this.store?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // Storage unavailable: the game still runs, it just will not remember.
    }
  }

  /** Keep the best of each statistic. Returns true when the grade improved. */
  record(level: string, r: LevelRecord): boolean {
    const old = this.data.records[level];
    const grade = betterGrade(old?.grade ?? null, r.grade);
    this.data.records[level] = {
      grade,
      dragons: Math.max(old?.dragons ?? 0, r.dragons),
      gold: (old?.gold ?? false) || r.gold,
      seconds: Math.min(old?.seconds ?? Infinity, r.seconds),
    };
    if (!this.data.unlocks.includes(level)) this.data.unlocks.push(level);
    if (r.gold && !this.data.unlocks.includes(`${level}:gold`)) this.data.unlocks.push(`${level}:gold`);
    this.write();
    return !old || grade !== old.grade;
  }
}
