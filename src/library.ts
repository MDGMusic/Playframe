import type { Entry } from "./types";

export const GENRES = [
  "Racing",
  "FPS",
  "Action",
  "RPG",
  "Adventure",
  "Strategy",
  "Simulation",
  "Sports",
  "Platformer",
  "Puzzle",
];
const aliases: Record<string, string> = {
  racing: "Racing",
  race: "Racing",
  driving: "Racing",
  fps: "FPS",
  "first person shooter": "FPS",
  "first-person shooter": "FPS",
  action: "Action",
  "action adventure": "Action",
  "action-adventure": "Action",
  rpg: "RPG",
  "role playing": "RPG",
  "role-playing": "RPG",
  "role-playing game": "RPG",
  jrpg: "RPG",
  arpg: "RPG",
  adventure: "Adventure",
  exploration: "Adventure",
  strategy: "Strategy",
  rts: "Strategy",
  "turn-based strategy": "Strategy",
  simulation: "Simulation",
  sim: "Simulation",
  sports: "Sports",
  sport: "Sports",
  platformer: "Platformer",
  platform: "Platformer",
  puzzle: "Puzzle",
};
// Exact known titles only. Source links are recorded in docs/performance-library.md.
const knownGenres: Record<string, string[]> = {
  "9 kings": ["Strategy"],
  "9 kings demo": ["Strategy"],
  robobeat: ["FPS", "Action"],
};
export function categoryGenres(categories: string[]): string[] {
  return [
    ...new Set(
      categories.map((c) => aliases[c.trim().toLowerCase()]).filter(Boolean),
    ),
  ];
}
export function gameGenres(entry: Entry): string[] {
  const genres =
    entry.genres !== undefined
      ? entry.genres.filter((g) => GENRES.includes(g))
      : categoryGenres(entry.categories);
  if (
    entry.genres === undefined &&
    !genres.length &&
    knownGenres[entry.name.trim().toLowerCase()]
  )
    return knownGenres[entry.name.trim().toLowerCase()];
  return genres.length ? genres : ["Uncategorized"];
}
export function librarySections(
  entries: Entry[],
): { title: string; entries: Entry[] }[] {
  const games = entries.filter((e) => e.kind === "game");
  const recent = games
    .filter((e) => (e.lastPlayed || 0) > 0)
    .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
  return [
    { title: "Recently played", entries: recent },
    ...[...GENRES, "Uncategorized"].map((title) => ({
      title,
      entries: games.filter((e) => gameGenres(e).includes(title)),
    })),
  ].filter((section) => section.entries.length > 0);
}
