// Makieta Tatr w three.js.
// Relief jest generowany z położenia i wysokości punktów TKT (plus kilku
// najwyższych szczytów spoza listy), więc jest uproszczony — nie jest to DEM.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";

// ---------------------------------------------------------------------------
// Geografia
// ---------------------------------------------------------------------------

const BOUNDS = { west: 19.62, east: 20.27, south: 49.135, north: 49.305 };
const KM_PER_DEG_LON = 72.75; // cos(49.2°) * 111.32
const KM_PER_DEG_LAT = 111.2;
const LON_C = (BOUNDS.west + BOUNDS.east) / 2;
const LAT_C = (BOUNDS.south + BOUNDS.north) / 2;
const WIDTH = (BOUNDS.east - BOUNDS.west) * KM_PER_DEG_LON;
const DEPTH = (BOUNDS.north - BOUNDS.south) * KM_PER_DEG_LAT;
const EXAG = 2.2; // przewyższenie
const BASE_M = 780; // dno kotlin
const PLINTH_Y = 0.9; // spód makiety (jednostki sceny = km)

const toX = (lon) => (lon - LON_C) * KM_PER_DEG_LON;
const toZ = (lat) => -(lat - LAT_C) * KM_PER_DEG_LAT; // północ = -z
const toY = (meters) => (meters / 1000) * EXAG;

// Przybliżone współrzędne punktów TKT (id z wykazu PTT): [szer., dł.]
const COORDS = {
  1: [49.1794, 20.0881], 2: [49.1806, 20.0866], 3: [49.1622, 19.9998],
  4: [49.1667, 20.1847], 5: [49.1744, 20.1545], 6: [49.1978, 20.1775],
  7: [49.1717, 20.0587], 8: [49.1800, 20.1680], 9: [49.1660, 20.0303],
  10: [49.1846, 20.0716], 11: [49.2195, 20.0095], 12: [49.2182, 20.0286],
  13: [49.1830, 20.1455], 14: [49.2186, 20.0345], 15: [49.1870, 19.8420],
  16: [49.2185, 20.0390], 17: [49.2190, 20.0410], 18: [49.2060, 20.2270],
  19: [49.2205, 20.0220], 20: [49.2200, 20.0436], 21: [49.1880, 19.8000],
  22: [49.1800, 19.7860], 23: [49.2005, 19.7155], 24: [49.1960, 19.8290],
  25: [49.1985, 20.0441], 26: [49.2080, 19.7090], 27: [49.2040, 19.7330],
  28: [49.1930, 19.8460], 29: [49.2246, 20.0144], 30: [49.2045, 19.7210],
  31: [49.1835, 19.8600], 32: [49.2017, 19.7955], 33: [49.2045, 19.7470],
  34: [49.2320, 19.9122], 35: [49.1490, 20.0290], 36: [49.2350, 19.9246],
  37: [49.2306, 19.9000], 38: [49.2050, 19.7520], 39: [49.2120, 19.7080],
  40: [49.1870, 19.7880], 41: [49.2075, 19.7630], 42: [49.2140, 19.6960],
  43: [49.1880, 20.2320], 44: [49.1921, 20.0420], 45: [49.2283, 19.9939],
  46: [49.2367, 19.9498], 47: [49.1990, 19.8130], 48: [49.2318, 19.9817],
  49: [49.1530, 20.0820], 50: [49.2200, 19.6720], 51: [49.2508, 19.9338],
  52: [49.2160, 19.7790], 53: [49.2275, 20.0475], 54: [49.2210, 19.8350],
  55: [49.2280, 19.6560], 56: [49.2210, 19.8030], 57: [49.2290, 19.7800],
  58: [49.2590, 20.0780], 59: [49.2720, 20.0230], 60: [49.2775, 19.9890],
};

// Najwyższe szczyty spoza listy TKT — bez nich Tatry Wysokie byłyby za niskie.
const CONTEXT_PEAKS = {
  gerlach: { at: [49.1640, 20.1338], height: 2655 },
  lomnica: { at: [49.1950, 20.2130], height: 2634 },
  lodowy: { at: [49.1990, 20.1700], height: 2627 },
  kiezmarski: { at: [49.1985, 20.2210], height: 2556 },
  wysoka: { at: [49.1754, 20.1076], height: 2547 },
  mieguszowiecki: { at: [49.1867, 20.0610], height: 2438 },
  kominiarski: { at: [49.2470, 19.8430], height: 1829 },
};

// Granie łączące punkty (uproszczony przebieg).
const RIDGES = [
  [55, 50, 42, 39, 26, 30, 27, 33, 38, 41],
  [27, 23],
  [41, 52, 57],
  [41, 32, 47, 24, 37, 34, 36, 46, 48, 45, 11],
  [47, 56],
  [24, 54, "kominiarski"],
  [24, 28, 15, 31],
  [47, 21, 40, 22],
  [46, 51],
  [11, 19, 12, 14, 16, 17, 20, 53],
  [19, 29],
  [11, 25, 44, "mieguszowiecki", 10, 1],
  [3, 9, 7, "mieguszowiecki"],
  [9, 35],
  [1, "wysoka", "gerlach", 5, 4],
  [5, 13, 8, "lodowy", 6],
  ["lodowy", "lomnica", "kiezmarski", 18],
  ["lomnica", 43],
];

const REGION_LABELS = [
  { text: "Tatry Zachodnie", at: [49.2150, 19.7650] },
  { text: "Tatry Wysokie", at: [49.1700, 20.1250] },
  { text: "Zakopane", at: [49.2960, 19.9550], town: true },
];

// ---------------------------------------------------------------------------
// Szum (deterministyczny, żeby makieta zawsze wyglądała tak samo)
// ---------------------------------------------------------------------------

function hash2(ix, iz) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz) * 2 - 1;
}

function fbm(x, z, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * valueNoise(x * freq + i * 17.3, z * freq - i * 9.1);
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

function ridged(x, z) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i += 1) {
    sum += amp * (1 - Math.abs(valueNoise(x * freq + 41.7, z * freq + i * 3.3)));
    freq *= 2.1;
    amp *= 0.5;
  }
  return sum - 0.5;
}

// ---------------------------------------------------------------------------
// Relief
// ---------------------------------------------------------------------------

function buildTerrainModel(places) {
  const nodes = new Map();
  places.forEach((place) => {
    const at = COORDS[place.id];
    if (!at) return;
    nodes.set(place.id, {
      x: toX(at[1]),
      z: toZ(at[0]),
      height: place.height,
      isPass: place.type === "przelecz",
    });
  });
  Object.entries(CONTEXT_PEAKS).forEach(([key, peak]) => {
    nodes.set(key, { x: toX(peak.at[1]), z: toZ(peak.at[0]), height: peak.height, isPass: false });
  });

  // Tatry Wysokie (granit) są strome, Zachodnie łagodniejsze.
  const radiusAt = (x) => {
    const t = THREE.MathUtils.smoothstep(x, toX(19.93), toX(20.03));
    return THREE.MathUtils.lerp(2.35, 1.45, t);
  };

  const cones = [];
  nodes.forEach((node, key) => {
    if (node.isPass || key === 2) return; // obie Rysy to jeden wierzchołek
    cones.push({ x: node.x, z: node.z, h: node.height, r: radiusAt(node.x) * (node.height < 1600 ? 0.62 : 1) });
  });

  const segments = [];
  RIDGES.forEach((chain) => {
    for (let i = 0; i < chain.length - 1; i += 1) {
      const a = nodes.get(chain[i]);
      const b = nodes.get(chain[i + 1]);
      if (!a || !b) continue;
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const dip = a.isPass || b.isPass ? 0 : Math.min(260, 70 + length * 55);
      segments.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, ha: a.height, hb: b.height, dip, len2: length * length });
    }
  });

  return function heightAt(x, z) {
    let h = BASE_M + 90 * fbm(x * 0.12, z * 0.12, 3);

    // Zawirowanie współrzędnych: stoki przestają być idealnymi stożkami.
    const wx = x + 0.9 * fbm(x * 0.35 + 5.2, z * 0.35, 3);
    const wz = z + 0.9 * fbm(x * 0.35, z * 0.35 - 7.7, 3);

    for (let i = 0; i < cones.length; i += 1) {
      const c = cones[i];
      const d = Math.hypot(wx - c.x, wz - c.z);
      const v = BASE_M + (c.h - BASE_M) * Math.exp(-d / c.r);
      if (v > h) h = v;
    }

    const r = radiusAt(x) * 1.05;
    for (let i = 0; i < segments.length; i += 1) {
      const s = segments[i];
      const dx = s.bx - s.ax;
      const dz = s.bz - s.az;
      let t = ((wx - s.ax) * dx + (wz - s.az) * dz) / s.len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = s.ax + dx * t;
      const pz = s.az + dz * t;
      const d = Math.hypot(wx - px, wz - pz);
      const crest = s.ha + (s.hb - s.ha) * t - s.dip * 4 * t * (1 - t);
      const v = BASE_M + (crest - BASE_M) * Math.exp(-d / r);
      if (v > h) h = v;
    }

    const relief = THREE.MathUtils.clamp((h - BASE_M) / 1700, 0, 1);
    const rocky = THREE.MathUtils.smoothstep(x, toX(19.95), toX(20.05));
    h += fbm(x * 0.85, z * 0.85) * (40 + 150 * relief);
    h += ridged(x * 2.4, z * 2.4) * relief * (60 + 140 * rocky);
    return h;
  };
}

const TERRAIN_VERTEX_HEAD = /* glsl */ `
  varying float vAlt;
`;

const TERRAIN_FRAGMENT_HEAD = /* glsl */ `
  varying float vAlt;
  uniform vec3 uForest;
  uniform vec3 uAlpine;
  uniform vec3 uRock;
  uniform vec3 uContour;

  float contourLine(float value, float width) {
    float w = fwidth(value);
    float dist = abs(fract(value - 0.5) - 0.5);
    float line = 1.0 - smoothstep(w * (width - 0.5), w * (width + 0.5), dist);
    // gęste warstwice na stromiznach wygaszamy, zamiast zlewać w plamę
    return line * (1.0 - smoothstep(0.18, 0.42, w));
  }
`;

const TERRAIN_FRAGMENT_COLOR = /* glsl */ `
  float altM = vAlt / ${EXAG.toFixed(2)} * 1000.0;
  vec3 tint = mix(uForest, uAlpine, smoothstep(1450.0, 1650.0, altM));
  tint = mix(tint, uRock, smoothstep(1850.0, 2050.0, altM));
  float minor = contourLine(altM / 100.0, 0.7);
  float major = contourLine(altM / 500.0, 1.2);
  tint = mix(tint, uContour, max(minor * 0.3, major * 0.62));
  diffuseColor.rgb = tint;
`;

function createTerrain(heightAt) {
  const cols = 430;
  const rows = Math.round(cols * (DEPTH / WIDTH));
  const count = (cols + 1) * (rows + 1);
  const positions = new Float32Array(count * 3);
  const heights = new Float32Array(count);

  for (let j = 0; j <= rows; j += 1) {
    const z = -DEPTH / 2 + (j / rows) * DEPTH;
    for (let i = 0; i <= cols; i += 1) {
      const x = -WIDTH / 2 + (i / cols) * WIDTH;
      const k = j * (cols + 1) + i;
      const h = heightAt(x, z);
      heights[k] = h;
      positions[k * 3] = x;
      positions[k * 3 + 1] = toY(h);
      positions[k * 3 + 2] = z;
    }
  }

  const indices = [];
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      const a = j * (cols + 1) + i;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uForest = { value: new THREE.Color("#c3ccbd") };
    shader.uniforms.uAlpine = { value: new THREE.Color("#d9ddd2") };
    shader.uniforms.uRock = { value: new THREE.Color("#ecedea") };
    shader.uniforms.uContour = { value: new THREE.Color("#94643f") };
    shader.vertexShader = TERRAIN_VERTEX_HEAD + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n  vAlt = position.y;",
    );
    shader.fragmentShader = TERRAIN_FRAGMENT_HEAD + shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>\n${TERRAIN_FRAGMENT_COLOR}`,
    );
  };

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return { mesh, plinth: createPlinth(positions, cols, rows) };
}

// Boki makiety — przekrój bryły, jak w modelu z gipsu.
function createPlinth(positions, cols, rows) {
  const edge = [];
  const at = (i, j) => {
    const k = (j * (cols + 1) + i) * 3;
    return [positions[k], positions[k + 1], positions[k + 2]];
  };
  for (let i = 0; i <= cols; i += 1) edge.push(at(i, 0));
  for (let j = 1; j <= rows; j += 1) edge.push(at(cols, j));
  for (let i = cols - 1; i >= 0; i -= 1) edge.push(at(i, rows));
  for (let j = rows - 1; j >= 0; j -= 1) edge.push(at(0, j));

  const verts = [];
  for (let n = 0; n < edge.length - 1; n += 1) {
    const [x1, y1, z1] = edge[n];
    const [x2, y2, z2] = edge[n + 1];
    verts.push(
      x1, y1, z1, x1, PLINTH_Y, z1, x2, y2, z2,
      x2, y2, z2, x1, PLINTH_Y, z1, x2, PLINTH_Y, z2,
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({ color: "#cfd3ca", roughness: 1, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// Znaczniki
// ---------------------------------------------------------------------------

const TRAIL = { red: "#c3262f", blue: "#23569f" };

function drawMark(ctx, x, y, w, h, color) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y + h / 3, w, h / 3);
  ctx.strokeStyle = "rgba(38, 42, 43, 0.55)";
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
}

function flagTexture(colors) {
  const markW = 96;
  const markH = 64;
  const gap = 10;
  const canvas = document.createElement("canvas");
  canvas.width = colors.length * markW + (colors.length - 1) * gap;
  canvas.height = markH;
  const ctx = canvas.getContext("2d");
  colors.forEach((color, index) => drawMark(ctx, index * (markW + gap), 0, markW, markH, color));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: canvas.width / canvas.height };
}

// ---------------------------------------------------------------------------
// Scena
// ---------------------------------------------------------------------------

const HOME_AZIMUTH = 0.55; // od północnego wschodu: długa bryła układa się po przekątnej kadru
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function createAtlas({ container, places, whoReached, describe, onSelect, onHover }) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const heightAt = buildTerrainModel(places);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.append(renderer.domElement);

  const labelRenderer = new CSS2DRenderer();
  Object.assign(labelRenderer.domElement.style, { position: "absolute", inset: "0", pointerEvents: "none" });
  container.append(labelRenderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 500);

  // Światło z zachodu-północnego zachodu, nisko — rzeźbi granie.
  scene.add(new THREE.HemisphereLight("#f3f5f0", "#7f877a", 1.15));
  const sun = new THREE.DirectionalLight("#fff8ec", 3.1);
  sun.position.set(-34, 26, -16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 22, bottom: -22, near: 1, far: 120 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);

  const { mesh: terrain, plinth } = createTerrain(heightAt);
  scene.add(terrain, plinth);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.ShadowMaterial({ color: "#3a4035", opacity: 0.16 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = PLINTH_Y - 0.002;
  ground.receiveShadow = true;
  scene.add(ground);

  // --- znaczniki ---
  const flagCache = new Map();
  const getFlag = (key, colors) => {
    if (!flagCache.has(key)) flagCache.set(key, flagTexture(colors));
    return flagCache.get(key);
  };

  const poleGeometry = new THREE.CylinderGeometry(0.028, 0.028, 1, 6);
  poleGeometry.translate(0, 0.5, 0);
  const poleMaterial = new THREE.MeshStandardMaterial({ color: "#3b4142", roughness: 0.7 });
  const dotGeometry = new THREE.SphereGeometry(0.11, 16, 12);

  const pins = new Map();
  const pinGroup = new THREE.Group();
  scene.add(pinGroup);

  places.forEach((place) => {
    const at = COORDS[place.id];
    if (!at) return;
    const x = toX(at[1]);
    const z = toZ(at[0]);
    const surface = toY(heightAt(x, z));
    const reached = whoReached(place.id);
    const group = new THREE.Group();
    group.position.set(x, surface, z);
    pinGroup.add(group);

    const pin = { id: place.id, group, reached, anchor: new THREE.Vector3(x, surface, z), baseScale: 1 };

    if (reached.length) {
      const poleHeight = 1.0;
      const pole = new THREE.Mesh(poleGeometry, poleMaterial);
      pole.scale.y = poleHeight;
      pole.castShadow = true;
      group.add(pole);

      const colors = reached.map((person) => (person === "mateusz" ? TRAIL.red : TRAIL.blue));
      const { texture, aspect } = getFlag(reached.join("+"), colors);
      const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: true });
      const sprite = new THREE.Sprite(material);
      const flagH = 0.42;
      sprite.center.set(0, 1);
      sprite.scale.set(flagH * aspect, flagH, 1);
      sprite.position.y = poleHeight;
      group.add(sprite);

      pin.sprite = sprite;
      sprite.userData.placeId = place.id;
      pin.flagSize = sprite.scale.clone();
      pin.anchor.y = surface + poleHeight;
      pin.pick = new THREE.Vector3(x, surface + poleHeight - flagH / 2, z);
    } else {
      const material = new THREE.MeshStandardMaterial({ color: "#363c3d", roughness: 0.6, transparent: true });
      const dot = new THREE.Mesh(dotGeometry, material);
      dot.position.y = 0.06;
      dot.castShadow = true;
      group.add(dot);
      pin.dot = dot;
      pin.anchor.y = surface + 0.2;
      pin.pick = pin.anchor.clone();
    }

    pins.set(place.id, pin);
  });

  // --- etykiety ---
  REGION_LABELS.forEach((label) => {
    const element = document.createElement("div");
    element.className = label.town ? "map-place map-place--town" : "map-place";
    element.textContent = label.text;
    const object = new CSS2DObject(element);
    const x = toX(label.at[1]);
    const z = toZ(label.at[0]);
    object.position.set(x, toY(heightAt(x, z)) + (label.town ? 0.25 : 1.4), z);
    scene.add(object);
  });

  const makeLabel = () => {
    const element = document.createElement("div");
    element.className = "map-label";
    element.hidden = true;
    const object = new CSS2DObject(element);
    object.center.set(0.5, 1);
    scene.add(object);
    return { element, object, id: null };
  };
  const hoverLabel = makeLabel();
  const selectLabel = makeLabel();

  function showLabel(label, id) {
    label.id = id;
    if (id == null) {
      label.element.hidden = true;
      return;
    }
    const pin = pins.get(id);
    const info = describe(id);
    label.element.replaceChildren();
    const title = document.createElement("strong");
    title.textContent = info.name;
    const meta = document.createElement("span");
    meta.textContent = `${info.height} m n.p.m., ${info.who}`;
    label.element.append(title, meta);
    label.object.position.copy(pin.anchor);
    label.element.hidden = false;
  }

  // --- kamera ---
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 9;
  controls.maxDistance = 120;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = 1.3;
  controls.screenSpacePanning = false;
  controls.zoomToCursor = true;

  let width = 1;
  let height = 1;
  let needsRender = true;
  let tween = null;

  // Najmniejsza odległość, z której cała makieta mieści się w kadrze.
  const corners = [];
  [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => [PLINTH_Y, toY(2400)].forEach((y) => {
    corners.push(new THREE.Vector3((sx * WIDTH) / 2, y, (sz * DEPTH) / 2));
  })));
  const probe = new THREE.PerspectiveCamera();

  function fitDistance(target, direction, margin) {
    probe.copy(camera);
    let low = 10;
    let high = 200;
    for (let step = 0; step < 18; step += 1) {
      const mid = (low + high) / 2;
      probe.position.copy(target).addScaledVector(direction, mid);
      probe.lookAt(target);
      probe.updateMatrixWorld();
      const fits = corners.every((corner) => {
        const p = corner.clone().project(probe);
        return Math.abs(p.x) <= margin && Math.abs(p.y) <= margin;
      });
      if (fits) high = mid;
      else low = mid;
    }
    return high;
  }

  function homeView() {
    const narrow = width / height < 0.9;
    const target = new THREE.Vector3(0.5, 1.8, 0.6);
    const direction = viewDirection(HOME_AZIMUTH, 0.62);
    // Na wąskim ekranie cała bryła byłaby maleńka — kadrujemy środek pasma.
    const distance = fitDistance(target, direction, narrow ? 1.5 : 1.04);
    return { target, position: target.clone().addScaledVector(direction, distance) };
  }

  // azymut 0 = patrzymy z północy (od Zakopanego) na południe
  function viewDirection(azimuth, elevation) {
    return new THREE.Vector3(
      Math.sin(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      -Math.cos(azimuth) * Math.cos(elevation),
    );
  }

  function flyTo(target, position, duration = 1300) {
    if (reducedMotion || duration === 0) {
      controls.target.copy(target);
      camera.position.copy(position);
      controls.update();
      needsRender = true;
      return;
    }
    tween = {
      start: performance.now(),
      duration,
      fromTarget: controls.target.clone(),
      fromPosition: camera.position.clone(),
      toTarget: target.clone(),
      toPosition: position.clone(),
    };
  }

  function flyToPin(id) {
    const pin = pins.get(id);
    if (!pin) return;
    const offset = camera.position.clone().sub(controls.target);
    const flat = Math.atan2(offset.x, -offset.z);
    const target = pin.anchor.clone();
    target.y -= 0.4;
    flyTo(target, target.clone().add(viewDirection(flat, 0.6).multiplyScalar(27)));
  }

  // Zwykłe kółko przewija stronę; Ctrl/⌘ + kółko (i szczypanie na touchpadzie) przybliża.
  let wheelHintTimer = 0;
  container.addEventListener("wheel", (event) => {
    if (event.ctrlKey || event.metaKey) return;
    event.stopPropagation();
    container.classList.add("show-wheel-hint");
    clearTimeout(wheelHintTimer);
    wheelHintTimer = setTimeout(() => container.classList.remove("show-wheel-hint"), 1400);
  }, { capture: true });

  controls.addEventListener("start", () => {
    tween = null;
  });
  controls.addEventListener("change", () => {
    needsRender = true;
    resetButtonUpdate();
  });

  // --- wybór i podświetlenie ---
  let selectedId = null;
  let hoveredId = null;
  let visibleIds = null;

  function applyPinStyles() {
    pins.forEach((pin) => {
      const active = pin.id === selectedId || pin.id === hoveredId;
      const dimmed = visibleIds && !visibleIds.has(pin.id);
      const scale = active ? 1.45 : 1;
      if (pin.sprite) {
        pin.sprite.scale.set(pin.flagSize.x * scale, pin.flagSize.y * scale, 1);
        pin.sprite.material.opacity = dimmed ? 0.2 : 1;
        pin.sprite.renderOrder = active ? 2 : 1;
      }
      if (pin.dot) {
        pin.dot.scale.setScalar(active ? 1.7 : 1);
        pin.dot.material.color.set(active ? "#111517" : "#363c3d");
        pin.dot.material.opacity = dimmed ? 0.2 : 1;
      }
    });
    needsRender = true;
  }

  function select(id, { fly = true } = {}) {
    selectedId = id;
    showLabel(selectLabel, id);
    if (hoverLabel.id === id) showLabel(hoverLabel, null);
    if (id != null && fly) flyToPin(id);
    applyPinStyles();
  }

  function hover(id) {
    if (hoveredId === id) return;
    hoveredId = id;
    showLabel(hoverLabel, id != null && id !== selectedId ? id : null);
    applyPinStyles();
  }

  function setVisible(ids) {
    visibleIds = ids;
    applyPinStyles();
  }

  // --- wskazywanie myszką / palcem (w przestrzeni ekranu, bo punkty bywają gęsto) ---
  const projected = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  function pickAt(clientX, clientY, radius) {
    const rect = renderer.domElement.getBoundingClientRect();

    // najpierw trafienie w samą flagę
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const flags = [];
    pins.forEach((pin) => {
      if (pin.sprite && (!visibleIds || visibleIds.has(pin.id))) flags.push(pin.sprite);
    });
    const hit = raycaster.intersectObjects(flags, false)[0];
    if (hit) return hit.object.userData.placeId;

    // potem najbliższy znacznik w promieniu kilku pikseli
    let best = null;
    let bestDistance = radius;
    pins.forEach((pin) => {
      if (visibleIds && !visibleIds.has(pin.id)) return;
      projected.copy(pin.pick).project(camera);
      if (projected.z > 1) return;
      const sx = rect.left + ((projected.x + 1) / 2) * rect.width;
      const sy = rect.top + ((1 - projected.y) / 2) * rect.height;
      const distance = Math.hypot(sx - clientX, sy - clientY);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = pin.id;
      }
    });
    return best;
  }

  let downAt = null;
  renderer.domElement.addEventListener("pointerdown", (event) => {
    downAt = { x: event.clientX, y: event.clientY };
  });
  renderer.domElement.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || event.buttons) return;
    const id = pickAt(event.clientX, event.clientY, 16);
    container.classList.toggle("is-pointing", id != null);
    if (id !== hoveredId) {
      hover(id);
      onHover?.(id);
    }
  });
  renderer.domElement.addEventListener("pointerleave", () => {
    container.classList.remove("is-pointing");
    hover(null);
    onHover?.(null);
  });
  renderer.domElement.addEventListener("pointerup", (event) => {
    if (!downAt || Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) > 6) return;
    const id = pickAt(event.clientX, event.clientY, event.pointerType === "mouse" ? 16 : 26);
    if (id != null) {
      select(id);
      onSelect?.(id);
    }
  });

  // --- przycisk powrotu do widoku ogólnego ---
  let resetButton = null;
  function resetButtonUpdate() {
    if (!resetButton) return;
    const home = homeView();
    const away = camera.position.distanceTo(home.position) > 2 || controls.target.distanceTo(home.target) > 1;
    resetButton.hidden = !away;
  }

  function reset() {
    const home = homeView();
    select(null, { fly: false });
    flyTo(home.target, home.position);
  }

  // --- rozmiar i pętla ---
  function resize() {
    width = Math.max(1, container.clientWidth);
    height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = `${width}px`;
    renderer.domElement.style.height = `${height}px`;
    labelRenderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    needsRender = true;
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  // Jedno wejście na start: kamera opada z wysoka do widoku ogólnego.
  const home = homeView();
  controls.target.copy(home.target);
  if (reducedMotion) {
    camera.position.copy(home.position);
  } else {
    const startDistance = home.position.distanceTo(home.target) * 1.25;
    camera.position.copy(home.target).add(viewDirection(-0.35, 1.18).multiplyScalar(startDistance));
    flyTo(home.target, home.position, 2600);
  }
  controls.update();

  function frame(now) {
    if (tween) {
      const t = Math.min(1, (now - tween.start) / tween.duration);
      const k = easeInOut(t);
      controls.target.lerpVectors(tween.fromTarget, tween.toTarget, k);
      camera.position.lerpVectors(tween.fromPosition, tween.toPosition, k);
      needsRender = true;
      if (t >= 1) tween = null;
    }

    // nie pozwalamy odjechać kamerą poza makietę
    controls.target.x = THREE.MathUtils.clamp(controls.target.x, -WIDTH / 2, WIDTH / 2);
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, -DEPTH / 2, DEPTH / 2);

    if (controls.update()) needsRender = true;

    if (needsRender) {
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
      needsRender = false;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  return {
    select,
    hover,
    setVisible,
    reset,
    bindResetButton(button) {
      resetButton = button;
      button.addEventListener("click", reset);
      resetButtonUpdate();
    },
  };
}
