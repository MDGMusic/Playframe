// @vitest-environment jsdom
import { test, expect, beforeEach, vi } from "vitest";
import { defaultState } from "../src/defaults";
import { builtinEntries } from "../src/builtin";
import {
  checkedWebUrl,
  validateWebLibrary,
  writeWebLibrary,
  readWebLibrary,
  startWebSession,
  checkpointWebSession,
} from "../src/webStorage";
beforeEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});
test("backup imports reject script URLs, credentialed links and remote artwork", () => {
  for (const url of [
    "javascript:alert(1)",
    "file:///C:/private",
    "https://user:secret@example.com",
  ])
    expect(() => checkedWebUrl(url)).toThrow();
  expect(checkedWebUrl("https://example.com/game")).toBe(
    "https://example.com/game",
  );
  const s = structuredClone(defaultState),
    entry = builtinEntries(["test.nes"])[0];
  entry.webRomId = "rom-id";
  s.entries = [entry];
  expect(validateWebLibrary(s).entries).toHaveLength(1);
  entry.hero = "https://untrusted.example/track";
  expect(() => validateWebLibrary(s)).toThrow();
  delete entry.hero;
  entry.genres = [5 as never];
  expect(() => validateWebLibrary(s)).toThrow();
});
test("confirmed ROM sessions checkpoint idempotently and preserve other edits", () => {
  vi.useFakeTimers();
  vi.setSystemTime(100000);
  const s = structuredClone(defaultState),
    entry = builtinEntries(["test.nes"])[0];
  entry.webRomId = "rom-id";
  entry.playtime = 20;
  s.entries = [entry];
  writeWebLibrary(s);
  const session = startWebSession(entry.id);
  vi.advanceTimersByTime(10000);
  checkpointWebSession(session);
  checkpointWebSession(session);
  expect(readWebLibrary().entries[0].playtime).toBe(30);
  const changed = readWebLibrary();
  changed.entries[0].favorite = true;
  writeWebLibrary(changed);
  vi.advanceTimersByTime(5000);
  checkpointWebSession(session);
  expect(readWebLibrary().entries[0]).toMatchObject({
    favorite: true,
    playtime: 35,
    lastPlayed: 100000,
  });
});
