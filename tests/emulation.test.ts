import { expect, it } from "vitest";
import { romEntries } from "../src/emulation";
it("launches each ROM through the emulator with paths preserved as individual arguments", () => {
  const paths = [
    "C:\\ROM folder\\Game One.nes",
    "C:\\ROM folder\\Game Two.nes",
  ];
  const entries = romEntries(
    [...paths, paths[0]],
    "C:\\Emulators\\Emulator.exe",
    "",
    '["--fullscreen"]',
  );
  expect(entries).toHaveLength(2);
  expect(entries[0].target).toBe("C:\\Emulators\\Emulator.exe");
  expect(entries[0].args).toEqual(["--fullscreen", paths[0]]);
  expect(entries[1].args).toEqual(["--fullscreen", paths[1]]);
  expect(entries[0].name).toBe("Game One");
  expect(entries[0].collections).toContain("Emulation");
  expect(entries[0].id).not.toBe(entries[1].id);
});
it("passes the RetroArch core before the ROM", () => {
  const entry = romEntries(
    ["C:\\games\\test.sfc"],
    "C:\\retroarch.exe",
    "C:\\cores\\snes.dll",
    "[]",
  )[0];
  expect(entry.args).toEqual([
    "-L",
    "C:\\cores\\snes.dll",
    "C:\\games\\test.sfc",
  ]);
  expect(entry.corePath).toBe("C:\\cores\\snes.dll");
});
it("rejects invalid emulator selections and malformed argument lists", () => {
  expect(() => romEntries(["test.nes"], "game.nes", "", "[]")).toThrow(
    "emulator",
  );
  for (const args of ["{}", "[1]", "[null]", '["bad\\u0000arg"]'])
    expect(() => romEntries(["test.nes"], "emu.exe", "", args)).toThrow();
  expect(() => romEntries([], "emu.exe", "", "[]")).toThrow("ROM");
});
import { emulatorEntry, emulationKey } from "../src/emulation";
it("adds ROM-only entries without an emulator or launch arguments", () => {
  const rom = "C:\\ROM folder\\Game.gba";
  const entry = romEntries(
    [rom],
    "",
    "",
    "malformed unused options",
    "system",
  )[0];
  expect(entry.target).toBe(rom);
  expect(entry.romPath).toBe(rom);
  expect(entry.romLaunchMode).toBe("system");
  expect(entry.args).toEqual([]);
  expect(entry.corePath).toBeUndefined();
});
it("adds an emulator by itself and supports duplicate detection without a ROM", () => {
  const entry = emulatorEntry("C:\\Apps\\mGBA.exe");
  expect(entry.kind).toBe("app");
  expect(entry.romPath).toBeUndefined();
  expect(entry.args).toEqual([]);
  expect(emulationKey(entry)).toBe(emulationKey({ ...entry, id: "different" }));
  const rom = romEntries(["C:\\games\\test.gba"], "", "", "[]", "system")[0];
  expect(emulationKey(rom)).not.toBe(emulationKey(entry));
});
