import { describe, expect, it } from "vitest";
import { parseSettings } from "./settings";

describe("parseSettings", () => {
  it("conserva lo que se eligió", () => {
    const chosen = { textScale: 1.25, theme: "dark", quality: "small", notify: false };
    expect(parseSettings(chosen)).toEqual(chosen);
  });

  it("sustituye lo que no se entiende, sin perder el resto", () => {
    const usual = { textScale: 1, theme: "windows", quality: "normal", notify: true };
    for (const broken of [undefined, null, "x", 3, []]) expect(parseSettings(broken)).toEqual(usual);
    expect(parseSettings({ theme: "dark", quality: "8K", notify: "sí" })).toEqual({ ...usual, theme: "dark" });
  });
});
