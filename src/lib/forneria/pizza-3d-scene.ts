/**
 * Forneria — scène Three.js de la vue 3D éclatée (sans React).
 *
 * Le plat est DESSINÉ d'après ses couches : une pizza (planPizzaLayers — pâte,
 * base, fromages, garnitures), un burger (planBurgerLayers — la pile entre
 * deux pains) ou une salade (planSaladLayers — le saladier, son lit, les
 * garnitures). Chaque ingrédient a sa forme (pizza-3d-shapes.ts,
 * burger-3d-shapes.ts, salad-3d-shapes.ts), posée sur ce qu'il y a dessous.
 * Rendu graphique, dans la charte : aplats en deux tons (MeshToonMaterial),
 * contour encre d'épaisseur constante à l'écran (coque inversée), pas de
 * texture. Rien à télécharger hors three : la scène est prête aussitôt.
 *
 * Chaque couche est fusionnée en deux maillages (pièces contourées, détails
 * sans contour) + sa coque : quelques appels de dessin, même sur mobile.
 *
 * Chargé dynamiquement (three ≈ 600 Ko) : ne l'importer qu'à l'ouverture de la
 * visionneuse. Le module n'écrit rien dans le DOM en dehors du conteneur reçu.
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { resolveLayer } from "./pizza-3d-toppings";
import { HeightField, layLayer, type Placed } from "./pizza-3d-layout";
import {
  CALZONE_FILL,
  CALZONE_PIVOT,
  CALZONE_RADIUS,
  DOUGH_RADIUS,
  DOUGH_TOP,
  buildCalzoneBase,
  buildCalzoneFlap,
  buildDough,
  hashSeed,
  mergeParts,
  regionFor,
  seededRng,
  type LayerGeometry,
  type Part,
} from "./pizza-3d-shapes";
import { BURGER_RADIUS, buildBurgerLayers } from "./burger-3d-shapes";
import { BOWL_RADIUS, BOWL_RIM_Y, buildSaladLayers } from "./salad-3d-shapes";
import type { PizzaForm } from "./pizza-3d";
import type { Pizza3dLayer, Pizza3dLayerKind } from "./types";
import type { View3dForm } from "./view-3d";

export type { LayerGeometry } from "./pizza-3d-shapes";

export type PizzaSceneView = "perspective" | "top";

/**
 * Position écran d'une étiquette de couche, recalculée à chaque image :
 * (x, y) le point d'attache sur le bord de la couche, `labelX` la colonne où
 * s'alignent les étiquettes (le trait de rappel va de l'un à l'autre).
 */
export type LabelPosition = { index: number; x: number; y: number; labelX: number; visible: boolean };

export type PizzaSceneOptions = {
  /** Couches dans l'ordre d'empilement — [0] est la base : la pâte, le talon du burger, le lit de la salade. */
  layers: Pizza3dLayer[];
  /** Graine du dessin (nom de l'article) : même plat, même disposition. */
  seed?: string;
  /** Pizza (défaut), calzone (la pâte refermée s'ouvre avant que les couches ne s'écartent), burger ou salade. */
  form?: View3dForm;
  /** prefers-reduced-motion : transitions immédiates, pas d'animation d'entrée. */
  reducedMotion?: boolean;
  onLabels?: (labels: LabelPosition[]) => void;
  /**
   * Place laissée aux étiquettes à droite, en fraction de la largeur du cadre
   * (selon cette largeur) : à l'éclatement, la pizza glisse d'autant vers la
   * gauche. Absent : pas de décalage.
   */
  labelRoom?: (width: number) => number;
};

export type PizzaScene = {
  setSpread(value: number): void;
  getSpread(): number;
  setView(view: PizzaSceneView): void;
  setAutoRotate(on: boolean): void;
  /** Couche mise en avant (les autres s'estompent, étiquette seule visible) ; -1 = aucune. */
  setActiveLayer(index: number): void;
  /** Suspend le rendu (bloc hors écran) ; false le reprend. */
  setPaused(on: boolean): void;
  reset(): void;
  dispose(): void;
};

/** Écartement vertical entre deux couches à 100 % d'éclatement (plus la hauteur de ce qui dépasse). */
const SPREAD_STEP = 1.6;
/** Hauteur propre d'une couche au-delà de laquelle la suivante s'écarte d'autant (burrata, œuf…). */
const TALL_LAYER = 0.35;
/** Écartement entre deux couches d'un burger : fermé, il est déjà monté ; on ne fait que les séparer. */
const BURGER_STEP = 1.2;
/** Vue du dessus, relative au point visé. */
const TOP_VIEW = new THREE.Vector3(0.01, 22, 0.1);
/** Inclinaison des couches vers la caméra à l'éclatement : on voit leur contenu, pas leur tranche. */
const FAN_TILT = 0.2;
/** Ouverture complète du dessus d'un calzone : il bascule presque à plat derrière la pliure. */
const FLAP_OPEN = (170 * Math.PI) / 180;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Encre de la charte (--ink-900) pour le contour. */
const INK = "#141210";
/** Épaisseur du contour, en pixels CSS. */
const OUTLINE_PX = 1.6;

/** Caméra à même azimut et même distance que celle de la pizza, à l'élévation voulue (en degrés). */
const orbit = (elevation: number, distance: number) => {
  const e = (elevation * Math.PI) / 180;
  const azimuth = Math.atan2(10.2, 15.3);
  return new THREE.Vector3(Math.sin(azimuth) * Math.cos(e) * distance, Math.sin(e) * distance, Math.cos(azimuth) * Math.cos(e) * distance);
};

/**
 * Ce qui change d'un plat à l'autre pour la scène : l'encombrement (cadrage,
 * colonne des étiquettes), la caméra, le bord de chaque couche (anneau
 * pointillé, attache de l'étiquette) et l'écartement des couches.
 */
type Dish = {
  /** Pour l'accessibilité du canvas : « Pizza en trois dimensions ». */
  noun: string;
  /** La couche 0 : pâte, talon, lit. */
  base: Pizza3dLayerKind;
  /** Rayon d'encombrement. */
  radius: number;
  /** Hauteur du plat au repos, au-delà de celle d'une pizza (cadrage). */
  height: (built: LayerGeometry[]) => number;
  /** Point visé au repos ; il monte avec la pile à l'éclatement. */
  home: (built: LayerGeometry[]) => THREE.Vector3;
  /** Caméra de la visionneuse et des vignettes, relative au point visé (l'angle reste le même quand la pile monte). */
  view: THREE.Vector3;
  still: THREE.Vector3;
  /** Plus bas que la caméra peut descendre (angle depuis la verticale). */
  maxPolar: number;
  /** À l'éclatement, la base penche vers la caméra comme les autres couches (pas le saladier : on verrait moins son flanc). */
  tiltBase: boolean;
  /** Bord des couches : un cercle, ou l'arc de la demi-lune d'un calzone. */
  arc: number;
  /** Rayon du bord de la couche i, et hauteur de son attache. */
  reach: (built: LayerGeometry[], i: number) => number;
  anchor: (built: LayerGeometry[], i: number) => number;
  /** Hauteur de chaque couche à 100 % d'éclatement. */
  offsets: (built: LayerGeometry[]) => number[];
  /** Un calzone occupe la moitié avant du disque : on le recentre un peu. */
  bodyZ: number;
};

const pizzaDish: Dish = {
  noun: "Pizza",
  base: "dough",
  radius: DOUGH_RADIUS,
  height: () => 0,
  home: () => new THREE.Vector3(0, 0.3, 0),
  view: new THREE.Vector3(10.2, 7.6, 15.3),
  // Vignette d'une carte sans photo : même azimut, même distance, de plus haut — on voit la garniture.
  still: new THREE.Vector3(9.1, 11.2, 13.7),
  maxPolar: Math.PI * 0.43,
  tiltBase: true,
  arc: Math.PI * 2,
  reach: (_b, i) => (i === 0 ? DOUGH_RADIUS : 2.62),
  anchor: (b, i) => b[i].plane + (i === 0 ? 0.15 : 0.02),
  offsets: (b) => explodedOffsets(b),
  bodyZ: 0,
};

const DISHES: Record<View3dForm, Dish> = {
  pizza: pizzaDish,
  calzone: { ...pizzaDish, arc: Math.PI, reach: (_b, i) => (i === 0 ? CALZONE_RADIUS : CALZONE_FILL + 0.18), bodyZ: -0.6 },
  // Le burger se regarde presque de face : c'est sa pile qui compte. Étiquettes à mi-hauteur de chaque couche.
  burger: {
    noun: "Burger",
    base: "bun",
    radius: BURGER_RADIUS,
    height: (b) => b[b.length - 1].top,
    home: (b) => new THREE.Vector3(0, b[b.length - 1].top * 0.46, 0),
    view: orbit(12, 20.3),
    still: orbit(15, 19.9),
    maxPolar: Math.PI * 0.49,
    tiltBase: true,
    arc: Math.PI * 2,
    reach: (b, i) => Math.min(BURGER_RADIUS, b[i].reach ?? BURGER_RADIUS),
    anchor: (b, i) => b[i].plane + Math.min(0.35, (b[i].top - b[i].plane) * 0.5),
    offsets: (b) => b.map((_, i) => i * BURGER_STEP),
    bodyZ: 0,
  },
  // La salade se regarde d'un peu plus bas que la pizza : le saladier de
  // flanc, son bandeau, et le dôme qui dépasse du bord.
  salad: {
    noun: "Salade",
    base: "bed",
    radius: BOWL_RADIUS,
    height: (b) => Math.max(0, Math.max(...b.map((l) => l.top)) - 0.45),
    home: () => new THREE.Vector3(0, 1.0, 0),
    view: orbit(21, 20.3),
    still: orbit(26, 19.9),
    maxPolar: Math.PI * 0.45,
    tiltBase: false,
    arc: Math.PI * 2,
    reach: (b, i) => (i === 0 ? BOWL_RADIUS : Math.min(2.6, Math.max(2.2, b[i].reach ?? 2.4))),
    anchor: (b, i) => (i === 0 ? BOWL_RIM_Y : b[i].plane + 0.02),
    offsets: (b) => explodedOffsets(b),
    bodyZ: 0,
  },
};

/**
 * Dessine la pizza, sans rendu : pour chaque couche, ses pièces posées (hauteurs
 * de la pizza recomposée) et fusionnées. Même graine, même dessin. Pure et
 * sans WebGL — la scène en fait des maillages, les tests la mesurent.
 */
export function buildPizzaLayers(layers: Pizza3dLayer[], seed = "", form: PizzaForm = "pizza"): LayerGeometry[] {
  const rng = seededRng(hashSeed(`${seed}|${layers.map((l) => l.label).join("|")}`));
  const region = regionFor(form);
  const field = new HeightField();
  const reserved: Placed[] = [];
  const sort = (parts: Part[], outlined: Part[], details: Part[]) => {
    for (const p of parts) (p.outline ? outlined : details).push(p);
  };
  const built: LayerGeometry[] = layers.map((layer, i) => {
    const outlined: Part[] = [];
    const details: Part[] = [];
    let plane = DOUGH_TOP;
    if (i === 0) sort(form === "calzone" ? buildCalzoneBase(rng) : buildDough(rng), outlined, details);
    else plane = layLayer(resolveLayer(layer), rng, field, reserved, outlined, details, region);
    const geos = { outlined: mergeParts(outlined), details: mergeParts(details) };
    let top = plane;
    for (const g of [geos.outlined, geos.details]) {
      g?.computeBoundingBox();
      if (g?.boundingBox) top = Math.max(top, g.boundingBox.max.y);
    }
    return { ...geos, plane, top };
  });
  if (form === "calzone") {
    // Le dessus, une fois la garniture posée : assez haut pour la couvrir, sur
    // sa charnière (géométrie recentrée sur la pliure).
    const fillTop = Math.max(DOUGH_TOP, ...built.slice(1).map((b) => b.top));
    const flap = buildCalzoneFlap(rng, fillTop);
    for (const p of flap) p.geo.translate(0, -CALZONE_PIVOT, 0);
    const flapOutlined: Part[] = [];
    const flapDetails: Part[] = [];
    sort(flap, flapOutlined, flapDetails);
    built[0].hinge = { outlined: mergeParts(flapOutlined), details: mergeParts(flapDetails), pivotY: CALZONE_PIVOT };
  }
  return built;
}

/** Dessine le plat, sans rendu : la pizza (ou le calzone), le burger, la salade. */
export function buildDishLayers(layers: Pizza3dLayer[], seed = "", form: View3dForm = "pizza"): LayerGeometry[] {
  if (form === "burger") return buildBurgerLayers(layers, seed);
  if (form === "salad") return buildSaladLayers(layers, seed);
  return buildPizzaLayers(layers, seed, form);
}

/**
 * Hauteur de chaque couche à 100 % d'éclatement : un pas régulier, plus ce
 * qui dépasse de la couche du dessous — une burrata ne vient pas se mêler à
 * la couche suivante.
 */
export function explodedOffsets(built: Pick<LayerGeometry, "plane" | "top">[]): number[] {
  const out = [0];
  for (let i = 1; i < built.length; i++) {
    const below = built[i - 1];
    out.push(out[i - 1] + SPREAD_STEP + Math.max(0, below.top - below.plane - TALL_LAYER));
  }
  return out;
}

/** Coque inversée : contour d'épaisseur constante à l'écran, le long des normales lissées. */
function outlineGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const nor = geo.getAttribute("normal") as THREE.BufferAttribute;
  const key = (i: number) => `${Math.round(pos.getX(i) * 1e4)}|${Math.round(pos.getY(i) * 1e4)}|${Math.round(pos.getZ(i) * 1e4)}`;
  const sums = new Map<string, THREE.Vector3>();
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    const s = sums.get(k) ?? new THREE.Vector3();
    s.x += nor.getX(i);
    s.y += nor.getY(i);
    s.z += nor.getZ(i);
    sums.set(k, s);
  }
  const smooth = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const s = sums.get(key(i)) as THREE.Vector3;
    const l = s.length() || 1;
    smooth.set([s.x / l, s.y / l, s.z / l], i * 3);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", pos);
  out.setAttribute("smoothNormal", new THREE.BufferAttribute(smooth, 3));
  return out;
}

type OutlineUniforms = { uThickness: { value: number }; uResolution: { value: THREE.Vector2 }; uColor: { value: THREE.Color } };

function outlineMaterial(uniforms: OutlineUniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      attribute vec3 smoothNormal;
      uniform float uThickness;
      uniform vec2 uResolution;
      void main() {
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec4 tip = projectionMatrix * modelViewMatrix * vec4(position + smoothNormal * 0.02, 1.0);
        vec2 dir = (tip.xy / tip.w - clip.xy / clip.w) * uResolution;
        float len = length(dir);
        if (len > 1e-5) clip.xy += (dir / len) * uThickness * 2.0 / uResolution * clip.w;
        gl_Position = clip;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Rendu commun à la visionneuse et aux vignettes : fond transparent, ombres douces, sRGB. */
function newRenderer(params: THREE.WebGLRendererParameters): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, ...params });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  return renderer;
}

type StagedPizza = {
  root: THREE.Group;
  /** Un groupe par couche, de la pâte vers le haut. */
  groups: THREE.Group[];
  /** Les matières de chaque couche (estompage). */
  materials: THREE.MeshToonMaterial[][];
  /** Le dessus d'un calzone, sur sa charnière (la pliure, axe x). */
  flap: THREE.Group | null;
  sun: THREE.DirectionalLight;
  built: LayerGeometry[];
};

/**
 * Le plat posé dans sa scène, au repos : lumières, couches (pièces
 * contourées + leur coque, détails), sol d'ombre. Commun à la visionneuse et
 * à la vignette — même dessin, même lumière. Tout ce qui est créé ici (hors
 * la coque, fournie) est versé dans `disposables`.
 */
function stagePizza(
  scene: THREE.Scene,
  layers: Pizza3dLayer[],
  seed: string | undefined,
  form: View3dForm,
  hullMaterial: THREE.ShaderMaterial,
  disposables: { dispose(): void }[],
): StagedPizza {
  // Deux tons nets : ambiance + un soleil ; l'ombre portée ajoute un troisième aplat.
  scene.add(new THREE.AmbientLight(0xffffff, 1.45));
  const sun = new THREE.DirectionalLight(0xffffff, 1.75);
  sun.position.set(-4, 9, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -7;
  sun.shadow.camera.right = 7;
  sun.shadow.camera.top = 9;
  sun.shadow.camera.bottom = -7;
  sun.shadow.normalBias = 0.02;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 2;
  scene.add(sun);

  const root = new THREE.Group();
  scene.add(root);
  root.rotation.y = -0.2;
  // Un calzone occupe la moitié avant du disque : on le recentre un peu.
  const body = new THREE.Group();
  body.position.z = DISHES[form].bodyZ;
  root.add(body);

  // Les couches, de la base vers le haut : deux maillages chacune (pièces
  // contourées + leur coque, détails), une matière par maillage (estompage).
  const built = buildDishLayers(layers, seed, form);
  const materials: THREE.MeshToonMaterial[][] = [];
  const addMeshes = (target: THREE.Group, outlined: THREE.BufferGeometry | null, details: THREE.BufferGeometry | null, mats: THREE.MeshToonMaterial[]) => {
    for (const geo of [outlined, details]) {
      if (!geo) continue;
      const mat = new THREE.MeshToonMaterial({ vertexColors: true });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      target.add(mesh);
      mats.push(mat);
      disposables.push(geo, mat);
      if (geo === outlined) {
        const hullGeo = outlineGeometry(geo);
        target.add(new THREE.Mesh(hullGeo, hullMaterial));
        disposables.push(hullGeo);
      }
    }
  };
  let flap: THREE.Group | null = null;
  const groups = built.map(({ outlined, details, hinge }) => {
    const g = new THREE.Group();
    body.add(g);
    const mats: THREE.MeshToonMaterial[] = [];
    addMeshes(g, outlined, details, mats);
    if (hinge) {
      flap = new THREE.Group();
      flap.position.y = hinge.pivotY;
      g.add(flap);
      addMeshes(flap, hinge.outlined, hinge.details, mats);
    }
    materials.push(mats);
    return g;
  });

  // Sol : l'ombre du plat (et des couches éclatées), en aplat encre.
  const floorGeo = new THREE.PlaneGeometry(60, 60);
  const floorMat = new THREE.ShadowMaterial({ color: 0x141210, opacity: 0.28 });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.01;
  floor.receiveShadow = true;
  scene.add(floor);
  disposables.push(floorGeo, floorMat);

  return { root, groups, materials, flap, sun, built };
}

/** Les couches doivent partir de la base du plat : la pâte, le talon du burger, le lit de la salade. */
function checkLayers(layers: Pizza3dLayer[], dish: Dish) {
  if (layers.length < 2 || layers[0].kind !== dish.base) throw new Error("Couches invalides : la base du plat doit être la première.");
}

export async function createPizzaScene(container: HTMLElement, opts: PizzaSceneOptions): Promise<PizzaScene> {
  const { layers } = opts;
  const form = opts.form ?? "pizza";
  const dish = DISHES[form];
  checkLayers(layers, dish);
  const reduced = !!opts.reducedMotion;
  const calzone = form === "calzone";

  const renderer = newRenderer({ powerPreference: "high-performance" });
  const canvas = renderer.domElement;
  canvas.style.position = "absolute";
  canvas.style.inset = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.outline = "none";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `${dish.noun} en trois dimensions. Glissez pour tourner, molette pour zoomer.`);
  canvas.tabIndex = 0;
  container.prepend(canvas);

  const disposables: { dispose(): void }[] = [renderer];

  try {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(21, 1, 0.1, 120);
    const outlineUniforms: OutlineUniforms = {
      uThickness: { value: OUTLINE_PX * renderer.getPixelRatio() },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uColor: { value: new THREE.Color(INK) },
    };
    const hullMaterial = outlineMaterial(outlineUniforms);
    disposables.push(hullMaterial);

    const { root, groups, materials, flap, sun, built } = stagePizza(scene, layers, opts.seed, form, hullMaterial, disposables);
    const home = dish.home(built);
    camera.position.copy(home).add(dish.view);
    const controls = new OrbitControls(camera, canvas);
    disposables.push(controls);
    controls.target.copy(home);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.minDistance = 13;
    controls.maxDistance = 36;
    controls.minPolarAngle = 0.04;
    controls.maxPolarAngle = dish.maxPolar;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 0.6;

    /** Hauteur de l'attache de chaque couche : anneau pointillé et étiquette. */
    const anchors = built.map((_, i) => dish.anchor(built, i));
    // Bord de chaque couche : un cercle, ou l'arc de la demi-lune (calzone).
    const arc = dish.arc;
    const reaches = built.map((_, i) => dish.reach(built, i));
    const reachOf = (i: number) => reaches[i];

    // Anneaux pointillés : le plan de chaque couche, visibles à l'éclatement.
    const ringMat = new THREE.LineDashedMaterial({ color: 0xfcf8f0, dashSize: 0.09, gapSize: 0.11, transparent: true, opacity: 0 });
    disposables.push(ringMat);
    groups.forEach((g, i) => {
      if (i === 0) return;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 128; k++) {
        const a = (k / 128) * arc;
        pts.push(new THREE.Vector3(Math.cos(a) * reachOf(i), anchors[i], Math.sin(a) * reachOf(i)));
      }
      const ringGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const ring = new THREE.Line(ringGeo, ringMat);
      ring.computeLineDistances();
      g.add(ring);
      disposables.push(ringGeo);
    });

    // Animation : l'écartement tend vers sa cible, la caméra suit la hauteur de
    // la pile (cible et champ de vision proportionnels au nombre de couches).
    let targetSpread = 0;
    let currentSpread = 0;
    let activeLayer = -1;
    const dim = layers.map(() => 1);
    let viewTarget: THREE.Vector3 | null = null;
    const offsets = dish.offsets(built);
    const stackHeight = offsets[offsets.length - 1];
    const targetLift = stackHeight * 0.46;
    const homeDistance = dish.view.length();
    const elevation0 = Math.atan2(dish.view.y, Math.hypot(dish.view.x, dish.view.z));
    const restHeight = dish.height(built);
    const fovFor = (extent: number) => (2 * Math.atan(extent / 2 / homeDistance) * 180) / Math.PI;
    /**
     * Champ vertical qui fait tenir la pile éclatée en hauteur ET le plat en
     * largeur — cadre étroit et haut compris (colonne, mobile en portrait) —,
     * calculé à la distance de repos : le zoom reste libre.
     */
    const frameFov = (spread: number, aspect: number, room: number) => {
      // Inclinées vers la caméra, les couches se voient plus profondes : on en tient compte.
      const tall = (stackHeight * spread + restHeight) * Math.cos(elevation0) + 2 * dish.radius * Math.sin(elevation0 + FAN_TILT * spread) + 1.6 + spread * 2.2;
      // Largeur utile : la place des étiquettes (à droite) est retirée du cadre.
      const wide = (2 * dish.radius * 1.14) / Math.max(0.5, 1 - 2 * room * spread);
      return Math.max(fovFor(tall), fovFor(wide / Math.max(0.1, aspect)));
    };
    // Place des étiquettes : à l'éclatement, le plat glisse vers la gauche du
    // cadre (décalage de la vue, pas de la caméra — l'orbite reste centrée).
    const labelRoom = () => opts.labelRoom?.(container.clientWidth) ?? 0;
    // Longue focale : les couches du haut et du bas se voient sous le même angle.
    const baseFov = () => (container.clientWidth / Math.max(1, container.clientHeight) < 1 ? 25 : 19.5);
    const clock = new THREE.Clock();
    const center = new THREE.Vector3();
    const edgeAt = new THREE.Vector3();
    const right = new THREE.Vector3();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const tilt = new THREE.Quaternion();
    const spin = new THREE.Quaternion();
    const rootInverse = new THREE.Quaternion();
    const proj = new THREE.Vector3();
    const labels: LabelPosition[] = layers.map((_, i) => ({ index: i, x: 0, y: 0, labelX: 0, visible: false }));
    let elapsed = 0;

    const resize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      renderer.setSize(w, h, false);
      renderer.getDrawingBufferSize(outlineUniforms.uResolution.value);
      camera.aspect = w / h;
      camera.fov = baseFov();
      camera.updateProjectionMatrix();
    };
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(container);
    resize();

    const toScreen = (v: THREE.Vector3, w: number, h: number) => {
      proj.copy(v).project(camera);
      return { x: (proj.x * 0.5 + 0.5) * w, y: (-proj.y * 0.5 + 0.5) * h };
    };

    const animate = () => {
      const delta = Math.min(clock.getDelta(), 0.05);
      elapsed += delta;
      const ease = reduced ? 1 : 1 - Math.exp(-delta * 6);
      currentSpread += (targetSpread - currentSpread) * ease;
      // Calzone : le dessus s'ouvre d'abord, les couches s'écartent ensuite.
      const lift = calzone ? smoothstep(0.3, 1, currentSpread) : currentSpread;
      if (flap) flap.rotation.x = -smoothstep(0, 0.55, currentSpread) * FLAP_OPEN;
      // Axe d'inclinaison : la droite de la caméra, dans le repère du plat.
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      right.y = 0;
      right.normalize().applyQuaternion(rootInverse.copy(root.quaternion).invert());
      groups.forEach((g, i) => {
        const bob = reduced ? 0 : Math.sin(elapsed * 1.3 + i * 0.9) * 0.028 * lift;
        g.position.y = lift * offsets[i] + bob;
        tilt.setFromAxisAngle(right, i === 0 && !dish.tiltBase ? 0 : FAN_TILT * lift);
        spin.setFromAxisAngle(yAxis, lift * 0.03 * i);
        g.quaternion.multiplyQuaternions(tilt, spin);
        // Couche mise en avant : les autres s'estompent vers l'encre.
        const goal = activeLayer < 0 || activeLayer === i ? 1 : 0.42;
        dim[i] += (goal - dim[i]) * (reduced ? 1 : 1 - Math.exp(-delta * 8));
        for (const m of materials[i]) m.color.setScalar(dim[i]);
      });
      ringMat.opacity = Math.max(0, lift - 0.25) * 0.5;
      // Éclatée, les ombres portées d'une couche sur l'autre brouilleraient la lecture.
      sun.shadow.intensity = 1 - lift;
      // La caméra monte avec la pile : même angle de vue, cadre recentré.
      const dy = home.y + lift * targetLift - controls.target.y;
      controls.target.y += dy;
      camera.position.y += dy;
      const cw = Math.max(1, container.clientWidth);
      const ch = Math.max(1, container.clientHeight);
      const room = labelRoom();
      camera.fov = Math.max(baseFov(), frameFov(lift, cw / ch, room));
      const offset = room * lift * cw;
      if (offset > 0.5) camera.setViewOffset(cw, ch, offset, 0, cw, ch);
      else if (camera.view) camera.clearViewOffset();
      camera.updateProjectionMatrix();
      if (viewTarget) {
        const goal = controls.target.clone().add(viewTarget);
        camera.position.lerp(goal, reduced ? 1 : 0.07);
        if (camera.position.distanceTo(goal) < 0.01) viewTarget = null;
      }
      controls.update(delta);
      // Les étiquettes se projettent avec la caméra de CETTE image, pas la précédente.
      camera.updateMatrixWorld();
      root.scale.setScalar(reduced ? 1 : Math.min(1, 0.94 + elapsed * 0.09));
      root.updateMatrixWorld();
      if (opts.onLabels) {
        const w = container.clientWidth;
        const h = container.clientHeight;
        // Étiquettes à droite de chaque couche, à l'écran, quel que soit l'angle
        // de la caméra : direction « droite » de la caméra, ramenée à l'horizontale.
        right.setFromMatrixColumn(camera.matrixWorld, 0);
        right.y = 0;
        right.normalize();
        const scale = root.scale.x;
        let column = 0;
        groups.forEach((g, i) => {
          // Attache : le point du bord de la couche le plus à droite à l'écran.
          const y = anchors[i];
          let best = -Infinity;
          const steps = calzone ? 12 : 24;
          for (let k = 0; k <= steps; k++) {
            const a = (k / steps) * arc;
            edgeAt.set(Math.cos(a) * reachOf(i), y, Math.sin(a) * reachOf(i));
            g.localToWorld(edgeAt);
            const p = toScreen(edgeAt, w, h);
            if (p.x > best) {
              best = p.x;
              labels[i].x = p.x;
              labels[i].y = p.y;
            }
          }
          center.set(0, y, 0);
          g.localToWorld(center);
          const col = toScreen(edgeAt.copy(center).addScaledVector(right, dish.radius * scale + 0.55), w, h);
          column = Math.max(column, col.x);
        });
        const elevation = Math.atan2(camera.position.y - controls.target.y, Math.hypot(camera.position.x - controls.target.x, camera.position.z - controls.target.z));
        for (const label of labels) {
          label.labelX = Math.max(label.x + 12, column);
          // Vue du dessus : les étiquettes se superposeraient toutes — masquées.
          label.visible = lift > 0.6 && elevation < 1.2 && (activeLayer < 0 || activeLayer === label.index);
        }
        opts.onLabels(labels);
      }
      renderer.render(scene, camera);
    };
    renderer.setAnimationLoop(animate);

    const onKey = (e: KeyboardEvent) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "-"].includes(e.key)) return;
      e.preventDefault();
      viewTarget = null;
      if (e.key === "ArrowLeft") root.rotation.y -= 0.15;
      if (e.key === "ArrowRight") root.rotation.y += 0.15;
      if (e.key === "ArrowUp") camera.position.y = Math.min(17, camera.position.y + 0.6);
      if (e.key === "ArrowDown") camera.position.y = Math.max(2, camera.position.y - 0.6);
      if (e.key === "+") camera.position.multiplyScalar(0.95);
      if (e.key === "-") camera.position.multiplyScalar(1.05);
    };
    canvas.addEventListener("keydown", onKey);
    const onStart = () => {
      viewTarget = null;
    };
    controls.addEventListener("start", onStart);

    const setView = (view: PizzaSceneView) => {
      viewTarget = (view === "top" ? TOP_VIEW : dish.view).clone();
    };

    let disposed = false;
    return {
      setSpread(value) {
        targetSpread = Math.max(0, Math.min(1, value));
        // Vue du dessus + éclatement : les couches se masqueraient — on repasse en perspective.
        if (targetSpread > 0.1 && camera.position.y - controls.target.y > 12) setView("perspective");
      },
      getSpread: () => targetSpread,
      setView,
      setAutoRotate(on) {
        controls.autoRotate = on;
      },
      setActiveLayer(i) {
        activeLayer = i;
      },
      setPaused(on) {
        if (disposed) return;
        renderer.setAnimationLoop(on ? null : animate);
      },
      reset() {
        targetSpread = 0;
        activeLayer = -1;
        root.rotation.y = -0.2;
        controls.autoRotate = false;
        setView("perspective");
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        renderer.setAnimationLoop(null);
        observer?.disconnect();
        canvas.removeEventListener("keydown", onKey);
        controls.removeEventListener("start", onStart);
        for (const d of disposables) d.dispose();
        // Rend le contexte WebGL tout de suite : ouvrir et fermer la visionneuse
        // (ou feuilleter une grille) n'accumule pas de contextes.
        renderer.forceContextLoss();
        canvas.remove();
      },
    };
  } catch (e) {
    for (const d of disposables) d.dispose();
    canvas.remove();
    throw e;
  }
}

/** Vignette d'une carte : le plat au repos, en image. Dimensions du cadre, en pixels CSS. */
export type PizzaStillOptions = {
  layers: Pizza3dLayer[];
  /** Graine du dessin : la même que la visionneuse (le nom), pour le même dessin. */
  seed?: string;
  form?: View3dForm;
  width: number;
  height: number;
};

type StillKit = {
  renderer: THREE.WebGLRenderer;
  uniforms: OutlineUniforms;
  hull: THREE.ShaderMaterial;
  /** La vignette précédente, libérée après le rendu de la suivante : ses programmes GPU resservent. */
  leftovers: { dispose(): void }[];
};

/** Sans vignette à dessiner depuis ce délai, le contexte WebGL est rendu au navigateur. */
const STILL_IDLE_MS = 15_000;
let stillKit: StillKit | null = null;
/** WebGL absent : on ne retente pas à chaque carte. */
let stillUnavailable: unknown = null;
let stillQueue: Promise<unknown> = Promise.resolve();
let stillWaiting = 0;
let stillIdle: ReturnType<typeof setTimeout> | null = null;

function createStillKit(): StillKit {
  if (stillUnavailable) throw stillUnavailable;
  try {
    // Hors page : le tampon reste lisible jusqu'à la copie de l'image.
    const renderer = newRenderer({ powerPreference: "low-power", preserveDrawingBuffer: true });
    const uniforms: OutlineUniforms = {
      uThickness: { value: OUTLINE_PX * renderer.getPixelRatio() },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uColor: { value: new THREE.Color(INK) },
    };
    const kit: StillKit = { renderer, uniforms, hull: outlineMaterial(uniforms), leftovers: [] };
    // Contexte repris par le navigateur : la prochaine vignette en ouvre un autre.
    renderer.domElement.addEventListener("webglcontextlost", () => {
      if (stillKit === kit) stillKit = null;
    });
    stillKit = kit;
    return kit;
  } catch (e) {
    stillUnavailable = e;
    throw e;
  }
}

function releaseStillKit() {
  stillIdle = null;
  const kit = stillKit;
  if (!kit) return;
  stillKit = null;
  for (const d of kit.leftovers) d.dispose();
  kit.hull.dispose();
  kit.renderer.dispose();
  kit.renderer.forceContextLoss();
}

async function drawStill(opts: PizzaStillOptions): Promise<Blob> {
  const { layers } = opts;
  const form = opts.form ?? "pizza";
  const dish = DISHES[form];
  checkLayers(layers, dish);
  // Une vignette par tâche : la page garde la main (défilement) entre deux dessins.
  await new Promise((resolve) => setTimeout(resolve, 0));
  const kit = stillKit ?? createStillKit();
  const { renderer, uniforms } = kit;
  const width = Math.max(1, Math.round(opts.width));
  const height = Math.max(1, Math.round(opts.height));
  renderer.setSize(width, height, false);
  renderer.getDrawingBufferSize(uniforms.uResolution.value);
  const disposables: { dispose(): void }[] = [];
  try {
    const scene = new THREE.Scene();
    const { built } = stagePizza(scene, layers, opts.seed, form, kit.hull, disposables);
    // Le plat remplit la vignette (74 % de la largeur, 80 % de la hauteur au
    // plus) : la marge laisse la place aux badges et à la pastille « 3D ».
    const aspect = width / height;
    const view = dish.still;
    const elevation = Math.atan2(view.y, Math.hypot(view.x, view.z));
    const extent = Math.max((2 * dish.radius) / 0.74 / aspect, (dish.height(built) * Math.cos(elevation) + 2 * dish.radius * Math.sin(elevation) + 0.6) / 0.8);
    const camera = new THREE.PerspectiveCamera((2 * Math.atan(extent / 2 / view.length()) * 180) / Math.PI, aspect, 0.1, 120);
    const home = dish.home(built);
    camera.position.copy(home).add(view);
    camera.lookAt(home);
    renderer.render(scene, camera);
    // toBlob fige l'image à l'appel : la vignette suivante peut redessiner aussitôt.
    return await new Promise<Blob>((resolve, reject) => {
      renderer.domElement.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Vignette 3D vide."))), "image/webp", 0.9);
    });
  } finally {
    for (const d of kit.leftovers) d.dispose();
    kit.leftovers = disposables;
  }
}

/**
 * Le plat entier (non éclaté), rendu une fois en image : ce qui tient
 * lieu de photo sur une carte qui n'en a pas. Une scène vivante par carte
 * épuiserait les contextes WebGL (le navigateur en limite le nombre) et la
 * batterie : un seul rendu pour toute la page, les vignettes passent l'une
 * après l'autre, et le contexte est rendu au navigateur quelques secondes
 * après la dernière.
 */
export function renderPizzaStill(opts: PizzaStillOptions): Promise<Blob> {
  if (stillIdle) clearTimeout(stillIdle);
  stillIdle = null;
  stillWaiting += 1;
  const run = stillQueue.then(() => drawStill(opts));
  stillQueue = run
    .catch(() => undefined)
    .then(() => {
      stillWaiting -= 1;
      if (stillWaiting === 0) stillIdle = setTimeout(releaseStillKit, STILL_IDLE_MS);
    });
  return run;
}
