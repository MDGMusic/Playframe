import { expect, it } from "vitest";
import { builtinCore, builtinEntries, builtinConsoles } from "../src/builtin";
import { romEntries, mergeEmulation } from "../src/emulation";
it("detects supported systems and requires a console for ambiguous images and archives", () => {
  for (const [ext, core] of Object.entries({
    nes: "fceumm",
    smc: "snes9x",
    gbc: "gambatte",
    gba: "mgba",
    gen: "picodrive",
    z64: "mupen64plus_next",
    nds: "desmume2015",
    pbp: "pcsx_rearmed",
    a26: "stella2014",
  }))
    expect(builtinCore(`Game.${ext.toUpperCase()}`)).toBe(core);
  for (const ext of ["bin", "zip", "7z", "iso", "exe", "lnk", "ps1"])
    expect(builtinCore(`Game.${ext}`)).toBeUndefined();
  expect(builtinCore("game.zip", "mgba")).toBe("mgba");
  expect(builtinCore("game.exe", "mgba")).toBeUndefined();
  expect(builtinCore("game.zip", "unbundled")).toBeUndefined();
  expect(builtinConsoles).toHaveLength(10);
});
it("creates built-in records without a separate executable and limits BIOS to PS1", () => {
  const gba = builtinEntries(["C:\\games\\a.gba"])[0];
  expect(gba.romLaunchMode).toBe("builtin");
  expect(gba.target).toBe(gba.romPath);
  expect(gba.args).toEqual([]);
  expect(gba.builtinCore).toBe("mgba");
  expect(
    builtinEntries(["C:\\games\\a.pbp"], "pcsx_rearmed", "C:\\bios.bin")[0]
      .biosPath,
  ).toBe("C:\\bios.bin");
  expect(
    builtinEntries(["C:\\games\\a.gba"], "mgba", "C:\\bios.bin")[0].biosPath,
  ).toBeUndefined();
  expect(() => builtinEntries(["C:\\games\\unsupported.iso"])).toThrow();
});
it("upgrades earlier ROM-only entries without discarding favorites, artwork or playtime", () => {
  const old = romEntries(["C:\\games\\a.gba"], "", "", "[]", "system")[0];
  old.favorite = true;
  old.cover = "cover.png";
  old.playtime = 120;
  old.name = "Custom name";
  const upgraded = mergeEmulation([old], builtinEntries(["C:\\games\\a.gba"]));
  expect(upgraded).toHaveLength(1);
  expect(upgraded[0]).toMatchObject({
    id: old.id,
    romLaunchMode: "builtin",
    favorite: true,
    cover: "cover.png",
    playtime: 120,
    name: "Custom name",
  });
});
