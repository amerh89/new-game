# new-game

A home for my game projects. Each project lives in its own folder with its own
`package.json`, README and setup, so they don't interfere with each other.

| Folder | What it is |
| --- | --- |
| [`openings-pro/`](openings-pro/) | **OpeningsPro**: a chess openings trainer (Next.js PWA) with lessons, spaced repetition, quizzes, checkmate puzzles, Stockfish analysis and play against the computer |
| [`space-cadet/`](space-cadet/) | **Space Cadet: Galactic Remaster**: a 3D space pinball game (Next.js + react-three-fiber) |

## Working on a project

Change into the project's folder first, then use its own commands (each project has its own toolchain; see its README):

```bash
cd openings-pro
npm install
npm run dev
```

## Adding a new project

1. Create a new top-level folder, e.g. `my-next-game/`.
2. Put everything for that project inside it (code, README, `package.json`, `.gitignore`).
3. Add a row for it to the table above.
