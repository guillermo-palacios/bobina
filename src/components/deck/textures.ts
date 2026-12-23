/** Texturas y luces de la pletina. Todo se dibuja por código: no hay ni una imagen que cargar. */
import * as THREE from "three";

export const LETTERING = "'Hanken Grotesk Variable','Segoe UI',sans-serif";

type Paint = (g: CanvasRenderingContext2D, width: number, height: number) => void;

export function canvasTexture(width: number, height: number, paint: Paint): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d");
  if (g) paint(g, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

/** Números pseudoaleatorios con semilla: la pletina sale igual en todos los ordenadores. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

const gray = (value: number, alpha: number) => `rgba(${value},${value},${value},${alpha})`;

/** Metal cepillado: rayas horizontales finísimas de largo variable. */
export function brushed(): THREE.CanvasTexture {
  const texture = canvasTexture(1024, 1024, (g, w, h) => {
    const next = random(7);
    g.fillStyle = "#808080";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26_000; i++) {
      const value = Math.floor(next() * 255);
      const length = 30 + next() * 380;
      g.fillStyle = gray(value, 0.03 + next() * 0.075);
      const x = next() * w;
      const y = next() * h;
      g.fillRect(x, y, length, 1);
      g.fillRect(x - w, y, length, 1); // continúa por el otro lado: la textura se repite
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

type Rings = { seed: number; strength: number; streaks: number; size?: number; step?: number; width?: number; base?: string };

/** Surcos concéntricos: el torneado del metal o las vueltas de la cinta. */
export function rings({ seed, strength, streaks, size = 1024, step = 0.9, width = 1.15, base = "#808080" }: Rings) {
  return canvasTexture(size, size, (g, w) => {
    const next = random(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, w);
    g.translate(w / 2, w / 2);
    g.lineWidth = width;
    for (let r = 1; r < w / 2; r += step) {
      const value = Math.floor(next() * 255);
      g.strokeStyle = gray(value, strength * next());
      g.beginPath();
      g.arc(0, 0, r, 0, 7);
      g.stroke();
    }
    for (let i = 0; i < streaks; i++) {
      const value = next() > 0.5 ? 255 : 0;
      const angle = next() * 6.28;
      const r = (next() * w) / 2;
      g.strokeStyle = gray(value, strength * 0.55 * next());
      g.lineWidth = 1 + next() * 2;
      g.beginPath();
      g.arc(0, 0, r, angle, angle + 0.5 + next() * 2.4);
      g.stroke();
    }
  });
}

/** Dirección de la anisotropía: radial, que es como brilla un metal torneado. */
export function radialDirections(): THREE.DataTexture {
  const n = 256;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = x - n / 2 + 0.5;
      const dy = y - n / 2 + 0.5;
      const length = Math.hypot(dx, dy) || 1;
      data.set([127.5 + (127.5 * dx) / length, 127.5 + (127.5 * dy) / length, 255, 255], (y * n + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, n, n);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Ajusta una textura cuadrada a piezas cuyas UV son centímetros centrados en el origen. */
export function centered<T extends THREE.Texture>(texture: T, side: number): T {
  const copy = texture.clone() as T;
  copy.repeat.set(1 / side, 1 / side);
  copy.offset.set(0.5, 0.5);
  copy.needsUpdate = true;
  return copy;
}

/** Sombra difusa bajo cada bobina, donde casi toca la chapa. */
export const contactShadow = () =>
  canvasTexture(256, 256, (g) => {
    const gradient = g.createRadialGradient(128, 128, 70, 128, 128, 127);
    gradient.addColorStop(0, "rgba(0,0,0,.95)");
    gradient.addColorStop(0.55, "rgba(0,0,0,.42)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gradient;
    g.fillRect(0, 0, 256, 256);
  });

type Line = { text: string; size: number; weight: number; spacing: number; y: number };

/** Texto impreso o grabado sobre una pieza. */
export function lettering(color: string, lines: Line[]): THREE.CanvasTexture {
  const texture = canvasTexture(1024, 256, (g, w, h) => {
    g.fillStyle = color;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const line of lines) {
      g.font = `${line.weight} ${line.size}px ${LETTERING}`;
      g.letterSpacing = `${line.spacing}px`;
      g.fillText(line.text, w / 2, h * line.y);
    }
  });
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** El estudio fotográfico que se refleja en los metales: una cúpula tenue y cuatro pantallas de luz. */
export function studioReflections(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0x0b0c0d);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(40, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: `varying vec3 p;
        void main() { p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec3 p;
        void main() { gl_FragColor = vec4(mix(vec3(.055, .057, .062), vec3(.36, .37, .385), smoothstep(-.9, 1., p.y)), 1.); }`,
    }),
  );
  studio.add(dome);
  const light = (size: [number, number], position: [number, number, number], power: number, color = 0xffffff) => {
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(power),
      side: THREE.DoubleSide,
    });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(...size), material);
    panel.position.set(...position);
    panel.lookAt(0, 0, 0);
    studio.add(panel);
  };
  light([34, 9], [0, 19, 15], 4.6);
  light([5, 22], [-26, 4, 8], 3.2, 0xfff6ea);
  light([5, 20], [27, 3, 6], 2.8, 0xeaf2ff);
  light([30, 14], [0, 6, 34], 0.85);

  const generator = new THREE.PMREMGenerator(renderer);
  const result = generator.fromScene(studio, 0.012);
  generator.dispose();
  studio.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose();
      object.material.dispose();
    }
  });
  return result;
}
