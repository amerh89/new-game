export const LEVELS = [
  {
    id: "beginner",
    label: "Beginner",
    hint: "Slow and forgiving",
    skill: 0,
    depth: 2,
    movetime: 400,
  },
  {
    id: "casual",
    label: "Casual",
    hint: "A friendly game",
    skill: 3,
    depth: 5,
    movetime: 550,
  },
  {
    id: "club",
    label: "Club",
    hint: "Punishes loose moves",
    skill: 10,
    depth: 8,
    movetime: 700,
  },
  {
    id: "strong",
    label: "Strong",
    hint: "Full strength, short think",
    skill: 20,
    depth: 14,
    movetime: 1000,
  },
] as const;

export type LevelId = (typeof LEVELS)[number]["id"];
export type Level = (typeof LEVELS)[number];

/** How analysis searches. Strong, but capped so the phone stays responsive. */
export const ANALYSIS = {
  skill: 20,
  depth: 12,
  movetime: 1200,
  multipv: 1,
} as const;

export function levelById(id: string | null | undefined): Level {
  return LEVELS.find((level) => level.id === id) ?? LEVELS[1];
}
