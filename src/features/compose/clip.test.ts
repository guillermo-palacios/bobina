import { describe, expect, it } from "vitest";
import { moveEdge, orWhole } from "./clip";

describe("el fragmento", () => {
  const clip = { start: 10, end: 20 };

  it("no se cruza ni se sale del vídeo", () => {
    expect(moveEdge(clip, "start", 25, 60)).toEqual({ start: 19, end: 20 });
    expect(moveEdge(clip, "end", 3, 60)).toEqual({ start: 10, end: 11 });
    expect(moveEdge(clip, "end", 99, 60)).toEqual({ start: 10, end: 60 });
    expect(moveEdge(clip, "start", -4, 60)).toEqual({ start: 0, end: 20 });
  });

  it("deja de serlo si abarca todo", () => {
    expect(orWhole({ start: 0, end: 60 }, 60)).toBeNull();
    expect(orWhole(clip, 60)).toBe(clip);
  });
});
