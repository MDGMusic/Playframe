import { describe, it, expect } from "vitest";
import { defaultState, defaultTheme, validateTheme } from "../src/defaults";
import { controllerLabel, defaultProfile } from "../src/ControllerProfile";
import type { Entry } from "../src/types";
const entry: Entry = {
  id: "x",
  name: "Game",
  kind: "game",
  source: "manual",
  target: "C:\\game.exe",
  args: [],
  description: "",
  categories: [],
  collections: [],
  favorite: false,
  addedAt: 1,
  playtime: 0,
};
describe("desktop expansion compatibility", () => {
  it("keeps old layouts compatible and restores defaults for added controls", () => {
    const legacy = { ...defaultTheme } as Partial<typeof defaultTheme>;
    delete legacy.backgroundDim;
    delete legacy.backgroundBlur;
    delete legacy.cardGap;
    const parsed = validateTheme(legacy);
    expect(parsed.backgroundDim).toBe(0.55);
    expect(parsed.cardGap).toBe(24);
    expect(parsed.sections).toContain("apps");
  });
  it("rejects active or oversized inline backgrounds", () => {
    expect(() =>
      validateTheme({
        ...defaultTheme,
        backgroundImage: "data:image/svg+xml;base64,AAAA",
      }),
    ).toThrow();
    expect(() =>
      validateTheme({
        ...defaultTheme,
        backgroundImage: "data:image/png;base64," + "A".repeat(850000),
      }),
    ).toThrow();
    expect(
      validateTheme({
        ...defaultTheme,
        backgroundImage: "data:image/png;base64,AAAA",
      }).backgroundImage,
    ).toContain("png");
  });
  it("mapping defaults off and compatibility labels never pretend unknown games support a controller", () => {
    expect(defaultProfile.enabled).toBe(false);
    expect(controllerLabel(entry)).toContain("Not specified");
    expect(
      controllerLabel({ ...entry, controllerSupport: "native" }),
    ).toContain("Game handles input");
    expect(
      controllerLabel({ ...entry, controllerSupport: "keyboard" }),
    ).toContain("Mapping available");
  });
  it("startup stays opt-in with a background default", () => {
    expect(defaultState.settings.startWithWindows).toBe(false);
    expect(defaultState.settings.startupMode).toBe("background");
  });
});
