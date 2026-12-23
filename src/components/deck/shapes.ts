/** Formas de las piezas de la pletina. */
import * as THREE from "three";
import type { Point } from "./tape";

export const polar = (radius: number, angle: number): Point => [radius * Math.cos(angle), radius * Math.sin(angle)];

/** Ventana de la bobina entre dos radios, con brazos de ancho constante y esquinas redondeadas. */
export function reelWindow(center: number, inner: number, outer: number, halfArm: number, corner: number): THREE.Path {
  const path = new THREE.Path();
  const third = Math.PI / 3;
  const arm = (r: number) => Math.asin(halfArm / r);
  const start = (r: number) => center - third + arm(r);
  const end = (r: number) => center + third - arm(r);
  const outerTurn = corner / outer;
  const innerTurn = corner / inner;

  path.moveTo(...polar(outer, start(outer) + outerTurn));
  path.absarc(0, 0, outer, start(outer) + outerTurn, end(outer) - outerTurn, false);
  path.quadraticCurveTo(...polar(outer, end(outer)), ...polar(outer - corner, end(outer - corner)));
  path.lineTo(...polar(inner + corner, end(inner + corner)));
  path.quadraticCurveTo(...polar(inner, end(inner)), ...polar(inner, end(inner) - innerTurn));
  path.absarc(0, 0, inner, end(inner) - innerTurn, start(inner) + innerTurn, true);
  path.quadraticCurveTo(...polar(inner, start(inner)), ...polar(inner + corner, start(inner + corner)));
  path.lineTo(...polar(outer - corner, start(outer - corner)));
  path.quadraticCurveTo(...polar(outer, start(outer)), ...polar(outer, start(outer) + outerTurn));
  return path;
}

export function roundedRect(width: number, height: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const [x, y] = [-width / 2, -height / 2];
  const quarter = Math.PI / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.absarc(x + width - radius, y + radius, radius, -quarter, 0, false);
  shape.lineTo(x + width, y + height - radius);
  shape.absarc(x + width - radius, y + height - radius, radius, 0, quarter, false);
  shape.lineTo(x + radius, y + height);
  shape.absarc(x + radius, y + height - radius, radius, quarter, 2 * quarter, false);
  shape.lineTo(x, y + radius);
  shape.absarc(x + radius, y + radius, radius, 2 * quarter, 3 * quarter, false);
  return shape;
}

/** Curvas repartidas por longitud: three da los mismos puntos a un arco de 1 mm que a uno de 30 cm. */
function samplePath(path: THREE.Path, step: number): THREE.Vector2[] {
  return path.curves.flatMap((curve) => {
    const minimum = curve instanceof THREE.EllipseCurve ? 20 : 6;
    const divisions = curve instanceof THREE.LineCurve ? 1 : Math.max(minimum, Math.ceil(curve.getLength() / step));
    return curve.getPoints(divisions).slice(0, -1);
  });
}

export function simplify(shape: THREE.Shape, step: number): THREE.Shape {
  const simple = new THREE.Shape(samplePath(shape, step));
  simple.holes = shape.holes.map((hole) => new THREE.Path(samplePath(hole, step)));
  return simple;
}

export const extrude = (shape: THREE.Shape, depth: number, bevel: number, bevelSegments = 4, curveSegments = 8) =>
  new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments,
    curveSegments,
  });

/** Pieza torneada: un perfil [radio, altura] girado alrededor del eje Z. Sus UV son centímetros. */
export function lathe(profile: Point[], segments = 72): THREE.BufferGeometry {
  const geometry = new THREE.LatheGeometry(
    profile.map(([x, y]) => new THREE.Vector2(x, y)),
    segments,
  );
  geometry.rotateX(Math.PI / 2);
  return uvInCentimetres(geometry);
}

export function uvInCentimetres<T extends THREE.BufferGeometry>(geometry: T): T {
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i), position.getY(i));
  return geometry;
}
