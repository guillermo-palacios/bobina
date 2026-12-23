import { describe, expect, it } from "vitest";
import { isYouTubeLink, parseLink } from "./links";

describe("parseLink", () => {
  it("acepta lo que suele pegar un usuario", () => {
    expect(parseLink("  https://www.youtube.com/watch?v=jNQXAC9IVRw \n")?.href).toBe(
      "https://www.youtube.com/watch?v=jNQXAC9IVRw",
    );
    expect(parseLink("youtu.be/jNQXAC9IVRw")?.hostname).toBe("youtu.be");
  });

  it("rechaza lo que no es un enlace web", () => {
    for (const input of ["", "   ", "hola que tal", "hola", "ftp://example.com/x", "javascript:alert(1)", "https://localhost"]) {
      expect(parseLink(input), input).toBeNull();
    }
  });
});

describe("isYouTubeLink", () => {
  it("reconoce todas las variantes de YouTube", () => {
    for (const input of [
      "https://www.youtube.com/watch?v=jNQXAC9IVRw",
      "https://m.youtube.com/watch?v=jNQXAC9IVRw",
      "https://music.youtube.com/watch?v=jNQXAC9IVRw",
      "https://www.youtube.com/shorts/abc123",
      "youtu.be/jNQXAC9IVRw",
    ]) {
      expect(isYouTubeLink(input), input).toBe(true);
    }
  });

  it("no confunde otros dominios", () => {
    expect(isYouTubeLink("https://vimeo.com/123")).toBe(false);
    expect(isYouTubeLink("https://notyoutube.com/watch?v=x")).toBe(false);
  });
});
