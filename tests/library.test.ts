import { it, expect } from "vitest";
import { gameGenres, librarySections } from "../src/library";
import type { Entry } from "../src/types";
const game = (
  id: string,
  categories: string[] = [],
  lastPlayed?: number,
): Entry => ({
  id,
  name: id,
  kind: "game",
  source: "manual",
  target: "C:/game.exe",
  args: [],
  description: "",
  categories,
  collections: [],
  favorite: false,
  addedAt: 999999,
  lastPlayed,
  playtime: 0,
});
it("normalizes real categories, supports multiple genres, and never guesses FPS from a title", () => {
  expect(
    gameGenres(game("First-person", ["first-person shooter", "Action"])),
  ).toEqual(["FPS", "Action"]);
  expect(gameGenres(game("Racing game with no tags"))).toEqual([
    "Uncategorized",
  ]);
  expect(gameGenres(game("Game", ["Role-playing", "RPG", "racing"]))).toEqual([
    "RPG",
    "Racing",
  ]);
});
it("recently played uses actual play history, keeps genres, and excludes applications", () => {
  const sections = librarySections([
    game("old", ["racing"], 10),
    game("new", ["RPG", "Action"], 30),
    game("unplayed"),
    { ...game("app", ["Action"], 100), kind: "app" },
  ]);
  expect(sections[0].title).toBe("Recently played");
  expect(sections[0].entries.map((e) => e.id)).toEqual(["new", "old"]);
  expect(
    sections.find((s) => s.title === "Action")?.entries.map((e) => e.id),
  ).toEqual(["new"]);
  expect(
    sections.find((s) => s.title === "Uncategorized")?.entries.map((e) => e.id),
  ).toEqual(["unplayed"]);
});
it("recognizes verified installed titles while explicit user genres take precedence",()=>{
  expect(gameGenres(game("ROBOBEAT"))).toEqual(["FPS","Action"]);
  expect(gameGenres(game("9 Kings Demo"))).toEqual(["Strategy"]);
  expect(gameGenres({...game("ROBOBEAT"),genres:[]})).toEqual(["Uncategorized"]);
  expect(gameGenres({...game("ROBOBEAT"),genres:["Puzzle"]})).toEqual(["Puzzle"]);
});
