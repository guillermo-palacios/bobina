/**
 * La pletina de Bobina: un magnetófono de bobina abierta en 3D con materiales físicos.
 *
 * Medidas en centímetros; la chapa está en el plano XY y Z sale hacia quien mira. Para gastar poco,
 * lo que no se mueve se dibuja una sola vez (`#photograph`) y en cada cuadro solo se pinta lo que
 * gira; parada, no dibuja nada.
 */
import * as THREE from "three";
import { extrude, lathe, polar, reelWindow, roundedRect, simplify, uvInCentimetres } from "./shapes";
import { GUIDE_RADIUS, GUIDE_Y, HUB_RADIUS, REEL_RADIUS, tapePath, woundRadii } from "./tape";
import { brushed, centered, contactShadow, lettering, radialDirections, rings, studioReflections } from "./textures";

export type DeckTheme = "light" | "dark";
export type ScreenRect = { x: number; y: number; width: number; height: number; clipPath: string };

const REEL_Y = 1.5;
/** Alto de escena que se ve, sea cual sea el tamaño de la ventana. */
const VIEW_HEIGHT = 32.6;
const VIEW_TILT = 0.36;
const SCREEN = { maxWidth: 44, height: 17.6, y: 5.2 };
/** Centímetros de cinta por segundo. */
const TAPE_SPEED = 19;
const ARM = (Math.PI * 2) / 3;
/** Un cuadro más lento que esto (en segundos) se nota. */
const SLOW_FRAME = 0.034;

const THEMES = {
  light: { plate: 0xc4c4c1, roughness: 0.6, metalness: 0.5, block: 0x303337, blockMetalness: 0.5, engraving: "#d9dad9", exposure: 1.06 },
  dark: { plate: 0x2c2f32, roughness: 0.58, metalness: 0.55, block: 0xb4b6b6, blockMetalness: 0.85, engraving: "#1a1b1c", exposure: 1.02 },
} as const;

type Reel = {
  group: THREE.Group;
  /** Lo que gira. */
  spinning: THREE.Group;
  /** Silueta que solo da sombra: sustituye a la bobina al fotografiar lo que no se mueve. */
  ghost: THREE.Group;
  ghostTape: THREE.Mesh;
  /** Radio de la cinta enrollada; 0 obliga a rehacerla. */
  radius: number;
  setRadius: (radius: number) => void;
};

type Materials = ReturnType<typeof createMaterials>;

function createMaterials() {
  const directions = radialDirections();
  const turned = rings({ seed: 11, strength: 0.5, streaks: 60 });
  const turns = rings({ seed: 23, strength: 0.34, streaks: 14, size: 2048, step: 1.1, width: 1, base: "#c4c4c4" });
  const grain = brushed();
  grain.repeat.set(1 / 34, 1 / 15);
  const reel = 2 * REEL_RADIUS + 1;
  const Physical = THREE.MeshPhysicalMaterial;
  const Standard = THREE.MeshStandardMaterial;
  const horizontal = Math.PI / 2;
  return {
    plate: new Physical({ metalness: 1, anisotropy: 0.5, anisotropyRotation: horizontal, roughnessMap: grain, bumpMap: grain, bumpScale: 0.35 }),
    block: new Physical({ metalness: 0.9, roughness: 0.38, roughnessMap: grain, anisotropy: 0.6, anisotropyRotation: horizontal }),
    aluminium: new Physical({
      color: 0xd3d4d3, metalness: 1, roughness: 0.3, anisotropy: 0.86, anisotropyMap: centered(directions, reel),
      roughnessMap: centered(turned, reel), bumpMap: centered(turned, reel), bumpScale: 0.12,
    }),
    tape: new Physical({
      color: 0x4f392d, metalness: 0.88, roughness: 0.4, anisotropy: 0.97, anisotropyMap: centered(directions, reel),
      map: centered(turns, reel), bumpMap: centered(turns, reel), bumpScale: 0.16,
    }),
    ribbon: new Physical({ color: 0x6a4029, metalness: 0.25, roughness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.25, side: THREE.DoubleSide }),
    black: new Physical({ color: 0x17181a, metalness: 0.85, roughness: 0.36, anisotropy: 0.6, anisotropyMap: centered(directions, 12), roughnessMap: centered(turned, 12) }),
    cap: new Physical({ color: 0xc9cbcb, metalness: 1, roughness: 0.26, anisotropy: 0.9, anisotropyMap: centered(directions, 6), roughnessMap: centered(turned, 6) }),
    glass: new Physical({ color: 0x050606, metalness: 0, roughness: 0.9, specularIntensity: 0.05, envMapIntensity: 0.05 }),
    edge: new Standard({ color: 0xe4e5e4, metalness: 1, roughness: 0.16 }),
    chrome: new Standard({ color: 0xf0f1f1, metalness: 1, roughness: 0.09 }),
    rubber: new Standard({ color: 0x101112, metalness: 0, roughness: 0.72 }),
    hollow: new Standard({ color: 0x050505, roughness: 0.9 }),
    led: new Standard({ color: 0x2a0b06, emissive: 0xff3a1e, emissiveIntensity: 0 }),
    engraving: new Standard({ transparent: true, roughness: 0.5, metalness: 0.3 }),
    print: new Standard({ transparent: true, roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 }),
    /** No se ve, pero da sombra. */
    shadowOnly: new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
  };
}

export class Deck3D {
  readonly #renderer: THREE.WebGLRenderer;
  readonly #scene = new THREE.Scene();
  readonly #camera = new THREE.PerspectiveCamera(6, 1, 150, 480);
  readonly #reflections: THREE.WebGLRenderTarget;
  readonly #materials: Materials;
  readonly #reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  /** Chapa y sombras de contacto. */
  readonly #base: THREE.Mesh[] = [];
  readonly #contacts: THREE.Mesh[] = [];
  /** Bloque de cabezas, marco de la pantalla y tornillos. */
  readonly #fixed = new THREE.Group();
  readonly #screws: THREE.Group[] = [];
  readonly #screenFrame = new THREE.Group();
  /** Rodillos y eje. */
  readonly #rollers = new THREE.Group();
  readonly #guides: [THREE.Group, THREE.Group];
  readonly #pinchRoller = new THREE.Group();
  readonly #capstan: THREE.Mesh;
  readonly #supply: Reel;
  readonly #takeUp: Reel;
  readonly #ribbon: THREE.Mesh;

  #width = 0;
  #height = 0;
  #reelX = 0;
  #reelY = REEL_Y;
  #reelScale = 1;
  #guideX = 0;
  #screenWidth = 0;
  #pixelRatio = 1.5;
  #slowFrames = 0;
  #tooSlow = false;

  #visible = true;
  #progress = 0;
  #targetProgress = 0;
  #speed = 0;
  #targetSpeed = 0;
  #frame = 0;
  #lastTime: number | undefined;

  #photo: THREE.WebGLRenderTarget | null = null;
  #photoProgress = 0;
  #photoIsOld = true;

  /** Lanza una excepción si el equipo no puede dibujar en 3D con soltura. */
  constructor(canvas: HTMLCanvasElement) {
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "low-power",
      failIfMajorPerformanceCaveat: true,
    });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.#renderer = renderer;
    this.#reflections = studioReflections(renderer);
    this.#scene.environment = this.#reflections.texture;
    this.#materials = createMaterials();
    this.#scene.add(this.#fixed, this.#rollers);

    this.#addLights();
    this.#addPlate();
    const reel = this.#reelParts();
    this.#supply = this.#addReel(reel);
    this.#takeUp = this.#addReel(reel);
    this.#addHeadBlock();
    this.#guides = [this.#addGuide(), this.#addGuide()];
    this.#capstan = this.#addCapstan();
    this.#fixed.add(this.#screenFrame);
    this.#ribbon = this.#mesh(new THREE.BufferGeometry(), this.#materials.ribbon, this.#scene);
    this.#ribbon.frustumCulled = false;
    this.#supply.spinning.rotation.z = 0.35;
    this.#takeUp.spinning.rotation.z = 1.1;
  }

  setTheme(name: DeckTheme) {
    const theme = THEMES[name];
    const { plate, block, engraving } = this.#materials;
    plate.color.set(theme.plate);
    plate.roughness = theme.roughness;
    plate.metalness = theme.metalness;
    block.color.set(theme.block);
    block.metalness = theme.blockMetalness;
    engraving.map?.dispose();
    engraving.map = lettering(theme.engraving, [{ text: "Bobina", size: 104, weight: 600, spacing: 10, y: 0.5 }]);
    engraving.needsUpdate = true;
    this.#renderer.toneMappingExposure = theme.exposure;
    this.#photoIsOld = true;
    this.#requestFrame();
  }

  /** `progress` de 0 a 1. Al retroceder (otra descarga), la cinta se rebobina a la vista. */
  setState({ progress, running }: { progress: number; running: boolean }) {
    this.#targetProgress = THREE.MathUtils.clamp(progress, 0, 1);
    this.#targetSpeed = running ? 1 : 0;
    if (this.#reducedMotion.matches || (this.#lastTime === undefined && !running)) {
      this.#progress = this.#targetProgress;
    }
    const glow = running ? 2.2 : 0;
    if (this.#materials.led.emissiveIntensity !== glow) {
      this.#materials.led.emissiveIntensity = glow;
      this.#photoIsOld = true;
    }
    this.#requestFrame();
  }

  setVisible(visible: boolean) {
    this.#visible = visible;
    this.#lastTime = undefined;
    this.#requestFrame();
  }

  resize(width: number, height: number) {
    if (!width || !height || (width === this.#width && height === this.#height)) return;
    this.#width = width;
    this.#height = height;
    this.#renderer.setPixelRatio(this.#pixelRatio);
    this.#renderer.setSize(width, height, false);
    this.#aimCamera(width / height);
    this.#arrange(width / height);
    this.#photoIsOld = true;
    this.#requestFrame();
  }

  /** Dónde cae la pantalla, en píxeles, para colocar encima el texto con su misma forma. */
  screenRect(): ScreenRect {
    const corner = new THREE.Vector3();
    const outline = roundedRect(this.#screenWidth - 0.5, SCREEN.height - 0.5, 0.65)
      .getPoints(8)
      .map((point) => {
        corner.set(point.x, point.y + SCREEN.y, 0.34).project(this.#camera);
        return [((corner.x + 1) / 2) * this.#width, ((1 - corner.y) / 2) * this.#height];
      });
    const xs = outline.map(([x]) => x);
    const ys = outline.map(([, y]) => y);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    const points = outline.map(([px, py]) => `${(px - x).toFixed(2)}px ${(py - y).toFixed(2)}px`);
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y, clipPath: `polygon(${points.join()})` };
  }

  dispose() {
    cancelAnimationFrame(this.#frame);
    this.#visible = false;
    this.#scene.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    for (const material of Object.values(this.#materials)) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
    this.#photo?.dispose();
    this.#reflections.dispose();
    this.#renderer.dispose();
    this.#renderer.forceContextLoss();
  }

  /* ── Construcción ── */

  #mesh(geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, z = 0, castShadow = true): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.z = z;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  #addLights() {
    const key = new THREE.SpotLight(0xfffaf4, 2.1, 0, 0.62, 0.9, 0);
    key.position.set(-30, 60, 78);
    key.castShadow = true;
    key.shadow.mapSize.set(1280, 1280);
    key.shadow.camera.near = 40;
    key.shadow.camera.far = 160;
    key.shadow.radius = 2.2;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    key.shadow.intensity = 0.8;
    const rim = new THREE.PointLight(0xeaf1ff, 0.8, 0, 0);
    rim.position.set(64, 44, 60);
    this.#scene.add(key, key.target, rim);
  }

  #addPlate() {
    const plate = uvInCentimetres(new THREE.PlaneGeometry(200, 60));
    this.#base.push(this.#mesh(plate, this.#materials.plate, this.#scene, 0, false));
    const material = new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, opacity: 0.62, depthWrite: false });
    for (let i = 0; i < 2; i++) {
      const side = 2 * REEL_RADIUS + 9;
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(side, side), material);
      shadow.position.z = 0.02;
      this.#scene.add(shadow);
      this.#contacts.push(shadow);
      this.#base.push(shadow);
    }
  }

  /** Geometrías que comparten las dos bobinas. */
  #reelParts() {
    const outline = new THREE.Shape();
    outline.absarc(0, 0, REEL_RADIUS, 0, Math.PI * 2, false);
    for (let arm = 0; arm < 3; arm++) {
      outline.holes.push(reelWindow(-Math.PI / 2 + arm * ARM, 6.25, 12.05, 1.75, 0.95));
      for (const [distance, radius] of [[7.55, 0.34], [10.9, 0.24]]) {
        const hole = new THREE.Path();
        hole.absarc(...polar(distance, Math.PI / 2 + arm * ARM), radius, 0, Math.PI * 2, true);
        outline.holes.push(hole);
      }
    }
    this.#materials.print.map = lettering("#1b1c1d", [
      { text: "Bobina", size: 104, weight: 600, spacing: 14, y: 0.38 },
      { text: "26,5 cm  ·  1100 m", size: 42, weight: 500, spacing: 5, y: 0.78 },
    ]);
    return {
      flange: extrude(simplify(outline, 0.62), 0.06, 0.05, 2, 1),
      rim: new THREE.TorusGeometry(REEL_RADIUS - 0.03, 0.11, 8, 132),
    };
  }

  #addReel({ flange, rim }: { flange: THREE.BufferGeometry; rim: THREE.BufferGeometry }): Reel {
    const m = this.#materials;
    const group = new THREE.Group();
    const spinning = new THREE.Group();
    group.add(spinning);
    this.#scene.add(group);

    // Plato que sujeta la bobina, y las dos caras de aluminio con su canto pulido.
    this.#mesh(lathe([[0, 0.05], [6.6, 0.05], [6.75, 0.12], [6.75, 0.32], [6.6, 0.4], [0, 0.4]]), m.black, group);
    for (const z of [0.5, 1.92]) {
      this.#mesh(flange, m.aluminium, spinning, z);
      this.#mesh(rim, m.edge, spinning, z + 0.08);
    }

    // Núcleo y adaptador del eje.
    this.#mesh(lathe([[HUB_RADIUS, 0.6], [HUB_RADIUS, 1.9]], 96), m.edge, spinning, 0, false);
    this.#mesh(
      lathe([[4.35, 2], [4.35, 2.26], [4.2, 2.35], [2.75, 2.35], [2.6, 2.45], [2.6, 3.15], [2.42, 3.35], [1.9, 3.4], [1.75, 3.3], [1.7, 3.1], [0, 3.1]]),
      m.black,
      spinning,
    );
    this.#mesh(lathe([[1.62, 3.1], [1.62, 3.45], [1.45, 3.6], [0.55, 3.6], [0.42, 3.5], [0, 3.5]]), m.cap, spinning);
    this.#mesh(new THREE.TorusGeometry(4.37, 0.06, 6, 72), m.edge, spinning, 2.08, false);
    for (let arm = 0; arm < 3; arm++) {
      const angle = Math.PI / 2 + arm * ARM;
      const slot = this.#mesh(extrude(roundedRect(0.5, 1.15, 0.24), 0.05, 0.02, 2, 12), m.edge, spinning, 2.34, false);
      const [x, y] = polar(3.5, angle);
      slot.position.set(x, y, 2.34);
      slot.rotation.z = angle - Math.PI / 2;
      const screw = this.#mesh(lathe([[0.36, 2], [0.36, 2.14], [0.3, 2.19], [0.17, 2.19], [0.15, 2.1], [0, 2.1]], 32), m.chrome, spinning);
      const [sx, sy] = polar(5.15, angle + Math.PI / 3);
      screw.position.set(sx, sy, 0);
    }

    // La marca, impresa en uno de los brazos.
    const print = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.6), m.print);
    const [px, py] = polar(9.2, Math.PI / 2 + ARM);
    print.position.set(px, py, 2.037);
    print.rotation.z = ARM + Math.PI / 2;
    spinning.add(print);

    const setRadius = this.#addWoundTape(spinning);
    const ghost = new THREE.Group();
    ghost.visible = false;
    group.add(ghost);
    this.#mesh(new THREE.TorusGeometry(REEL_RADIUS - 0.65, 0.65, 8, 96).scale(1, 1, 0.9), m.shadowOnly, ghost, 1.2);
    const ghostTape = this.#mesh(new THREE.CylinderGeometry(1, 1, 1.4, 72).rotateX(Math.PI / 2), m.shadowOnly, ghost, 1.2);
    return { group, spinning, ghost, ghostTape, radius: 0, setRadius };
  }

  /** Cinta enrollada: su cara de arriba y su canto. Devuelve cómo cambiarla de radio. */
  #addWoundTape(parent: THREE.Group): (radius: number) => void {
    const n = 128;
    const position = new Float32Array((n + 1) * 6);
    const uv = new Float32Array((n + 1) * 4);
    const normal = new Float32Array((n + 1) * 6);
    const index: number[] = [];
    for (let i = 0; i <= n; i++) {
      normal[i * 6 + 2] = normal[i * 6 + 5] = 1;
      if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const face = new THREE.BufferGeometry();
    face.setAttribute("position", new THREE.BufferAttribute(position, 3));
    face.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    face.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    face.setIndex(index);
    this.#mesh(face, this.#materials.tape, parent, 1.78).frustumCulled = false;
    const edge = this.#mesh(new THREE.CylinderGeometry(1, 1, 1.16, n, 1, true).rotateX(Math.PI / 2), this.#materials.ribbon, parent, 1.2);

    return (radius) => {
      for (let i = 0; i <= n; i++) {
        const [x, y] = polar(1, (i / n) * Math.PI * 2);
        position.set([x * HUB_RADIUS, y * HUB_RADIUS, 0, x * radius, y * radius, 0], i * 6);
        uv.set([x * HUB_RADIUS, y * HUB_RADIUS, x * radius, y * radius], i * 4);
      }
      face.attributes.position.needsUpdate = face.attributes.uv.needsUpdate = true;
      edge.scale.set(radius, radius, 1);
    };
  }

  #addHeadBlock() {
    const m = this.#materials;
    this.#mesh(extrude(roundedRect(15.6, 4.7, 0.7), 2.5, 0.16, 5), m.block, this.#fixed, 0.02).position.y = -12.35;
    this.#mesh(extrude(roundedRect(15.75, 0.26, 0.05), 1.3, 0, 1), m.hollow, this.#fixed, 0.55, false).position.y = -13.3;
    const engraving = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), m.engraving);
    engraving.position.set(0, -11.9, 2.702);
    this.#fixed.add(engraving);
    this.#mesh(new THREE.CircleGeometry(0.17, 32), m.led, this.#fixed, 0, false).position.set(6.5, -11.9, 2.705);
    for (let i = 0; i < 4; i++) {
      const screw = new THREE.Group();
      this.#mesh(lathe([[0.55, 0], [0.55, 0.2], [0.46, 0.3], [0, 0.3]], 40), m.cap, screw);
      this.#mesh(new THREE.CircleGeometry(0.24, 6), m.hollow, screw, 0.305, false);
      screw.rotation.z = i * 1.3;
      this.#fixed.add(screw);
      this.#screws.push(screw);
    }
  }

  #addGuide(): THREE.Group {
    const guide = new THREE.Group();
    this.#mesh(
      lathe([[1.3, 0.05], [1.3, 0.45], [1.2, 0.52], [0.95, 0.52], [0.95, 1.9], [1.2, 1.9], [1.3, 1.97], [1.3, 2.2], [1.2, 2.3], [0.5, 2.3], [0.42, 2.2], [0, 2.2]]),
      this.#materials.chrome,
      guide,
    );
    this.#mesh(lathe([[0.4, 2.2], [0.4, 2.36], [0.32, 2.42], [0, 2.42]], 40), this.#materials.black, guide);
    this.#rollers.add(guide);
    return guide;
  }

  /** Eje de arrastre, con el rodillo de goma que aprieta la cinta contra él. */
  #addCapstan(): THREE.Mesh {
    const m = this.#materials;
    this.#rollers.add(this.#pinchRoller);
    this.#mesh(lathe([[1.42, 0.3], [1.42, 1.92], [1.32, 2.02], [0.85, 2.02]]), m.rubber, this.#pinchRoller);
    this.#mesh(lathe([[0.85, 1.9], [0.85, 2.14], [0.75, 2.22], [0.3, 2.22], [0.25, 2.14], [0, 2.14]], 56), m.cap, this.#pinchRoller);
    this.#pinchRoller.position.set(10.9, -14.7, 0);
    const capstan = this.#mesh(lathe([[0.36, 0], [0.36, 2.6], [0.3, 2.68], [0, 2.68]], 48), m.chrome, this.#rollers);
    capstan.position.set(10.9, -12.88, 0);
    return capstan;
  }

  /* ── Colocación según el tamaño de la ventana ── */

  #aimCamera(aspect: number) {
    const camera = this.#camera;
    const distance = VIEW_HEIGHT / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.aspect = aspect;
    camera.position.set(0, -Math.sin(VIEW_TILT) * distance - 0.2, Math.cos(VIEW_TILT) * distance);
    camera.lookAt(0, -0.2, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  #arrange(aspect: number) {
    const viewWidth = VIEW_HEIGHT * aspect;
    // En ventanas estrechas las bobinas encogen para dejar sitio a la pantalla.
    const scale = (this.#reelScale = THREE.MathUtils.clamp(0.76 + (aspect - 2.5) * 1.15, 0.76, 1));
    const radius = REEL_RADIUS * scale;
    const x = (this.#reelX = Math.max(viewWidth / 2 - radius - 1.55, radius + 8.15));
    const y = (this.#reelY = REEL_Y + (1 - scale) * 9);
    [this.#supply, this.#takeUp].forEach((reel, i) => {
      const side = i ? 1 : -1;
      reel.group.position.set(side * x, y, 0);
      reel.group.scale.set(scale, scale, 1);
      reel.radius = 0;
      this.#contacts[i].scale.setScalar(scale);
      this.#contacts[i].position.set(side * x + 0.7, y - 1.3, 0.02);
    });

    for (const part of [...this.#screenFrame.children]) {
      if (part instanceof THREE.Mesh) part.geometry.dispose();
      this.#screenFrame.remove(part);
    }
    const width = (this.#screenWidth = Math.min(2 * (x - radius) - 3.2, SCREEN.maxWidth));
    this.#mesh(extrude(roundedRect(width + 0.7, SCREEN.height + 0.7, 1.15), 0.12, 0.12), this.#materials.edge, this.#screenFrame, 0.02);
    this.#mesh(extrude(roundedRect(width, SCREEN.height, 0.85), 0.2, 0.06), this.#materials.glass, this.#screenFrame, 0.08, false);
    this.#screenFrame.position.y = SCREEN.y;

    const guideX = (this.#guideX = Math.max(Math.min(x - radius + 0.9, 16), 10.4));
    this.#guides[0].position.set(-guideX, GUIDE_Y, 0);
    this.#guides[1].position.set(guideX, GUIDE_Y, 0);
    this.#capstan.visible = this.#pinchRoller.visible = guideX > 13.2;

    const edge = viewWidth / 2 - 1.7;
    const corners = [[-edge, 14.9], [edge, 14.9], [-edge + 0.9, -13.6], [edge - 0.9, -13.6]];
    corners.forEach(([sx, sy], i) => this.#screws[i].position.set(sx, sy, 0));
  }

  /* ── Movimiento ── */

  #wind() {
    const { supply, takeUp } = woundRadii(this.#progress);
    if (Math.abs(supply - this.#supply.radius) < 0.0008) return;
    this.#supply.radius = supply;
    this.#takeUp.radius = takeUp;
    this.#supply.setRadius(supply);
    this.#takeUp.setRadius(takeUp);

    const [x, y, scale] = [this.#reelX, this.#reelY, this.#reelScale];
    const path = tapePath({ x: -x, y, r: supply * scale }, { x, y, r: takeUp * scale }, this.#guideX);
    const position: number[] = [];
    const index: number[] = [];
    for (const side of [path.left, path.right]) {
      side.forEach(([px, py], i) => {
        const k = position.length / 3;
        position.push(px, py, 0.62, px, py, 1.78);
        if (i) index.push(k - 2, k, k - 1, k - 1, k, k + 1);
      });
    }
    const geometry = this.#ribbon.geometry;
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
  }

  /** Dibuja aparte todo lo que no se mueve, con las sombras que recibe; queda como fondo. */
  #photograph() {
    const renderer = this.#renderer;
    const { width, height } = renderer.domElement;
    if (this.#photo?.width !== width || this.#photo.height !== height) {
      this.#photo?.dispose();
      this.#photo = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 });
    }
    const showFixed = (fixed: boolean) => {
      for (const reel of [this.#supply, this.#takeUp]) {
        reel.spinning.visible = !fixed;
        reel.ghost.visible = fixed;
        const tape = Math.max(6.3, reel.radius);
        reel.ghostTape.scale.set(tape, tape, 1);
      }
      this.#fixed.visible = fixed;
      for (const part of this.#base) part.visible = fixed;
    };
    // Lo que se mueve no sale en la foto, pero su sombra sí.
    const moving = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>([[this.#ribbon, this.#ribbon.material]]);
    this.#rollers.traverse((object) => {
      if (object instanceof THREE.Mesh) moving.set(object, object.material);
    });
    for (const mesh of moving.keys()) mesh.material = this.#materials.shadowOnly;
    showFixed(true);

    this.#scene.background = null;
    renderer.setRenderTarget(this.#photo);
    renderer.clear();
    renderer.render(this.#scene, this.#camera);
    renderer.setRenderTarget(null);

    for (const [mesh, material] of moving) mesh.material = material;
    showFixed(false);
    this.#scene.background = this.#photo.texture;
    this.#photoProgress = this.#progress;
    this.#photoIsOld = false;
  }

  #requestFrame() {
    if (!this.#frame && this.#visible && this.#width) {
      this.#frame = requestAnimationFrame((time) => this.#draw(time));
    }
  }

  #draw(time: number) {
    this.#frame = 0;
    const focused = document.hasFocus();
    // Sin el foco basta con la mitad de cuadros: quien mira está haciendo otra cosa.
    if (!focused && this.#speed && this.#lastTime !== undefined && time - this.#lastTime < 30) {
      return this.#requestFrame();
    }
    const elapsed = (time - (this.#lastTime ?? time)) / 1000;
    const dt = Math.min(0.05, elapsed);
    this.#lastTime = time;
    if (focused) this.#watchSpeed(elapsed);

    this.#speed += (this.#targetSpeed - this.#speed) * Math.min(1, dt * 2.6);
    if (Math.abs(this.#targetSpeed - this.#speed) < 0.004) this.#speed = this.#targetSpeed;
    const pending = this.#targetProgress - this.#progress;
    const rewinding = pending < -1e-4;
    if (rewinding) this.#progress = Math.max(this.#targetProgress, this.#progress - dt * 1.5);
    else this.#progress += Math.abs(pending) < 5e-4 ? pending : pending * Math.min(1, dt * 5);
    this.#wind();
    if (!this.#reducedMotion.matches) this.#spin((rewinding ? -4.5 : this.#speed) * TAPE_SPEED * dt);

    const moving = this.#speed > 0 || this.#targetSpeed > 0 || this.#progress !== this.#targetProgress;
    this.#adjustResolution(moving);
    if (this.#photoIsOld || Math.abs(this.#progress - this.#photoProgress) > 0.02) this.#photograph();
    this.#renderer.render(this.#scene, this.#camera);
    if (moving) this.#requestFrame();
    else this.#lastTime = undefined;
  }

  /** Avanza la cinta `length` centímetros: cada pieza gira según su radio, como en la realidad. */
  #spin(length: number) {
    if (!length) return;
    this.#supply.spinning.rotation.z += length / (this.#supply.radius * this.#reelScale);
    this.#takeUp.spinning.rotation.z += length / (this.#takeUp.radius * this.#reelScale);
    for (const guide of this.#guides) guide.rotation.z += length / GUIDE_RADIUS;
    this.#pinchRoller.rotation.z -= length / 1.42;
  }

  /** Si el equipo no llega a dibujar con fluidez, se renuncia a nitidez en marcha. */
  #watchSpeed(elapsed: number) {
    if (elapsed <= 0 || elapsed > 0.5) return;
    this.#slowFrames = Math.max(0, this.#slowFrames + (elapsed > SLOW_FRAME ? 1 : -1));
    if (this.#slowFrames > 40) this.#tooSlow = true;
  }

  #adjustResolution(moving: boolean) {
    const screen = devicePixelRatio;
    const still = Math.min(2.5, Math.max(2, screen * 1.5));
    const running = this.#tooSlow ? 1 : Math.min(2, Math.max(1.5, screen));
    const ratio = moving ? running : still;
    if (ratio === this.#pixelRatio) return;
    this.#pixelRatio = ratio;
    this.#renderer.setPixelRatio(ratio);
    this.#renderer.setSize(this.#width, this.#height, false);
    this.#photoIsOld = true;
  }
}
