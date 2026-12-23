import { describe, expect, it } from "vitest";
import { FULL_RADIUS, GUIDE_RADIUS, GUIDE_Y, HUB_RADIUS, lowerTangent, tapePath, woundRadii } from "./tape";

describe("woundRadii", () => {
  it("empieza con una bobina llena y termina con la otra", () => {
    expect(woundRadii(0).supply).toBeCloseTo(FULL_RADIUS);
    expect(woundRadii(1).takeUp).toBeCloseTo(FULL_RADIUS);
    expect(woundRadii(1).supply).toBeGreaterThan(HUB_RADIUS);
  });

  it("no pierde ni gana cinta por el camino", () => {
    const area = (p: number) => woundRadii(p).supply ** 2 + woundRadii(p).takeUp ** 2;
    for (const progress of [0.1, 0.38, 0.5, 0.99]) expect(area(progress)).toBeCloseTo(area(0));
  });
});

describe("tapePath", () => {
  const left = { x: -25, y: 1.5, r: 12 };
  const right = { x: 25, y: 1.5, r: 6 };

  it("roza los dos círculos por debajo", () => {
    const guide = { x: -12, y: GUIDE_Y, r: GUIDE_RADIUS };
    const angle = lowerTangent(left, guide);
    const normal = [Math.cos(angle), Math.sin(angle)];
    const distance = (c: typeof left) => c.x * normal[0] + c.y * normal[1] + c.r;
    expect(distance(left)).toBeCloseTo(distance(guide));
    expect(normal[1]).toBeLessThan(0);
  });

  it("sale de cada bobina y entra recta en las cabezas", () => {
    const path = tapePath(left, right, 12);
    for (const [reel, points] of [[left, path.left], [right, path.right]] as const) {
      expect(Math.hypot(points[0][0] - reel.x, points[0][1] - reel.y)).toBeCloseTo(reel.r);
      expect(points.at(-1)![1]).toBeCloseTo(points.at(-2)![1]);
    }
    expect(path.left.at(-1)![0]).toBeCloseTo(-path.right.at(-1)![0]);
  });
});
