// Makieta Tatr w three.js.
// Rzeźba terenu: prawdziwy model wysokości (Terrain Tiles / SRTM, EU-DEM),
// przycięty i zapisany w assets/terrain/ skryptem tools/build-terrain.py.
// Położenie punktów TKT: OpenStreetMap.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";

// ---------------------------------------------------------------------------
// Geografia
// ---------------------------------------------------------------------------

const TERRAIN_URL = new URL("../assets/terrain/", import.meta.url);
const BOUNDS = { west: 19.55, east: 20.36, south: 49.07, north: 49.335 };
const KM_PER_DEG_LON = 72.77; // cos(49.2°) * 111.32
const KM_PER_DEG_LAT = 111.2;
const LON_C = (BOUNDS.west + BOUNDS.east) / 2;
const LAT_C = (BOUNDS.south + BOUNDS.north) / 2;
const WIDTH = (BOUNDS.east - BOUNDS.west) * KM_PER_DEG_LON;
const DEPTH = (BOUNDS.north - BOUNDS.south) * KM_PER_DEG_LAT;
const EXAG = 1.8; // przewyższenie
const PLINTH_Y = 0.75; // spód makiety (jednostki sceny = km)

const toX = (lon) => (lon - LON_C) * KM_PER_DEG_LON;
const toZ = (lat) => -(lat - LAT_C) * KM_PER_DEG_LAT; // północ = -z
const toY = (meters) => (meters / 1000) * EXAG;

// Współrzędne punktów TKT (id z wykazu PTT) z OpenStreetMap: [szer., dł.].
// Wyjątek: Przełęcz pod Chłopkiem nie ma w OSM osobnego punktu —
// stoi tuż przy szczycie Chłopek.
const COORDS = {
  1: [49.17932, 20.08846], 2: [49.17958, 20.08811], 3: [49.16283, 20.00005],
  4: [49.16608, 20.18459], 5: [49.17528, 20.14546], 6: [49.19328, 20.18156],
  7: [49.18237, 20.04825], 8: [49.18878, 20.18492], 9: [49.16693, 20.02953],
  10: [49.18420, 20.06680], 11: [49.21942, 20.00931], 12: [49.21832, 20.02871],
  13: [49.17695, 20.14477], 14: [49.21868, 20.02765], 15: [49.18862, 19.84259],
  16: [49.22477, 20.03257], 17: [49.22570, 20.03273], 18: [49.21969, 20.20810],
  19: [49.21892, 20.02004], 20: [49.22694, 20.03329], 21: [49.19325, 19.80128],
  22: [49.17352, 19.74083], 23: [49.19806, 19.71035], 24: [49.19953, 19.81984],
  25: [49.19729, 20.04011], 26: [49.20142, 19.70266], 27: [49.20012, 19.72298],
  28: [49.19263, 19.84100], 29: [49.22518, 20.01458], 30: [49.19993, 19.72895],
  31: [49.19401, 19.71047], 32: [49.19747, 19.79510], 33: [49.19712, 19.74812],
  34: [49.23166, 19.90949], 35: [49.14964, 20.03906], 36: [49.23583, 19.91922],
  37: [49.23101, 19.90341], 38: [49.20023, 19.75745], 39: [49.20758, 19.70701],
  40: [49.18258, 19.74798], 41: [49.20757, 19.76313], 42: [49.21364, 19.68617],
  43: [49.20493, 20.23710], 44: [49.19176, 20.04499], 45: [49.22824, 19.98792],
  46: [49.23654, 19.93227], 47: [49.20566, 19.80759], 48: [49.23180, 19.98156],
  49: [49.14991, 20.08998], 50: [49.22266, 19.68210], 51: [49.25095, 19.93410],
  52: [49.21596, 19.75846], 53: [49.21647, 20.05752], 54: [49.21905, 19.83295],
  55: [49.21113, 19.64215], 56: [49.21910, 19.80373], 57: [49.23664, 19.76664],
  58: [49.25903, 20.07652], 59: [49.27166, 20.01630], 60: [49.27643, 19.98946],
};

const REGION_LABELS = [
  { text: "Tatry Zachodnie", at: [49.2150, 19.7650] },
  { text: "Tatry Wysokie", at: [49.2150, 20.1450] },
  { text: "Zakopane", at: [49.2960, 19.9550], town: true },
];

// Najwyższy szczyt Tatr — poza listą TKT, ale warto go widzieć (OSM: Gerlachovský štít).
const LANDMARK_PEAKS = [
  { name: "Gerlach", height: 2655, at: [49.1640, 20.1339] },
];

// ---------------------------------------------------------------------------
// Relief
// ---------------------------------------------------------------------------

async function loadTerrain() {
  const [meta, buffer] = await Promise.all([
    fetch(new URL("tatry.json", TERRAIN_URL)).then((response) => {
      if (!response.ok) throw new Error(`tatry.json: ${response.status}`);
      return response.json();
    }),
    fetch(new URL("tatry.bin", TERRAIN_URL)).then((response) => {
      if (!response.ok) throw new Error(`tatry.bin: ${response.status}`);
      return response.arrayBuffer();
    }),
  ]);
  const { cols, rows } = meta;
  const view = new DataView(buffer);
  const heights = new Float32Array(cols * rows);
  for (let k = 0; k < heights.length; k += 1) heights[k] = view.getUint16(k * 2, true) / 10;

  // wysokość (m) w dowolnym punkcie sceny — interpolacja dwuliniowa
  function heightAt(x, z) {
    const gx = THREE.MathUtils.clamp(((x + WIDTH / 2) / WIDTH) * (cols - 1), 0, cols - 1.001);
    const gz = THREE.MathUtils.clamp(((z + DEPTH / 2) / DEPTH) * (rows - 1), 0, rows - 1.001);
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const fx = gx - i;
    const fz = gz - j;
    const k = j * cols + i;
    return (
      heights[k] * (1 - fx) * (1 - fz) +
      heights[k + 1] * fx * (1 - fz) +
      heights[k + cols] * (1 - fx) * fz +
      heights[k + cols + 1] * fx * fz
    );
  }

  return { cols, rows, heights, heightAt };
}

const TERRAIN_VERTEX_HEAD = /* glsl */ `
  varying float vAlt;
  varying vec2 vMapUv;
`;

const TERRAIN_FRAGMENT_HEAD = /* glsl */ `
  varying float vAlt;
  varying vec2 vMapUv;
  uniform sampler2D uWater;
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
  vec4 water = texture2D(uWater, vMapUv);
  tint = mix(tint, water.rgb, water.a);
  diffuseColor.rgb = tint;
`;

function createTerrain({ cols: gridCols, rows: gridRows, heights }, waterTexture) {
  const cols = gridCols - 1;
  const rows = gridRows - 1;
  const count = gridCols * gridRows;
  const positions = new Float32Array(count * 3);

  for (let j = 0; j <= rows; j += 1) {
    const z = -DEPTH / 2 + (j / rows) * DEPTH;
    for (let i = 0; i <= cols; i += 1) {
      const x = -WIDTH / 2 + (i / cols) * WIDTH;
      const k = j * (cols + 1) + i;
      positions[k * 3] = x;
      positions[k * 3 + 1] = toY(heights[k]);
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
    shader.uniforms.uWater = { value: waterTexture };
    shader.vertexShader = TERRAIN_VERTEX_HEAD + shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
  vAlt = position.y;
  vMapUv = vec2((position.x + ${(WIDTH / 2).toFixed(4)}) / ${WIDTH.toFixed(4)}, (position.z + ${(DEPTH / 2).toFixed(4)}) / ${DEPTH.toFixed(4)});`,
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
// Szlaki i stawy (OpenStreetMap)
// ---------------------------------------------------------------------------

async function loadOsm() {
  try {
    const response = await fetch(new URL("osm.json", TERRAIN_URL));
    if (!response.ok) throw new Error(`osm.json: ${response.status}`);
    return await response.json();
  } catch (error) {
    console.warn("Brak danych szlaków i stawów:", error);
    return null;
  }
}

// [x, y] ze spakowanych liczb całkowitych do współrzędnych sceny
function unpack(packed, osm) {
  const points = [];
  for (let k = 0; k < packed.length; k += 2) {
    const lon = osm.bounds.west + packed[k] / osm.scale;
    const lat = osm.bounds.south + packed[k + 1] / osm.scale;
    points.push([toX(lon), toZ(lat)]);
  }
  return points;
}

// Stawy malujemy na teksturze nakładanej na teren — leżą idealnie na powierzchni.
function createWaterTexture(osm) {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = Math.round(2048 * (DEPTH / WIDTH));
  const ctx = canvas.getContext("2d");
  if (osm) {
    const sx = canvas.width / WIDTH;
    const sz = canvas.height / DEPTH;
    ctx.fillStyle = "#8db0c2";
    ctx.strokeStyle = "#5b88a1";
    ctx.lineWidth = 1.2;
    ctx.lineJoin = "round";
    osm.lakes.forEach((lake) => {
      const points = unpack(lake.p, osm);
      ctx.beginPath();
      points.forEach(([x, z], index) => {
        const px = (x + WIDTH / 2) * sx;
        const pz = (z + DEPTH / 2) * sz;
        if (index === 0) ctx.moveTo(px, pz);
        else ctx.lineTo(px, pz);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 8;
  return texture;
}

// Kolory szlaków lekko przygaszone, żeby nie konkurowały z flagami.
const TRAIL_LINE_COLORS = {
  red: "#c8463f",
  blue: "#3a6bb0",
  green: "#3b8a50",
  yellow: "#d9ae2c",
  black: "#2c3132",
};

function createTrails(osm, heightAt) {
  const group = new THREE.Group();
  const materials = [];
  if (!osm) return { group, materials };

  const step = 0.06; // km — linia idzie po terenie, a nie na skróty nad doliną
  const lift = 0.02;
  const byColor = new Map();

  osm.trails.forEach((trail) => {
    const points = unpack(trail.p, osm);
    const segments = byColor.get(trail.c) ?? [];
    for (let k = 0; k < points.length - 1; k += 1) {
      const [x1, z1] = points[k];
      const [x2, z2] = points[k + 1];
      const parts = Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / step));
      let px = x1;
      let pz = z1;
      let py = toY(heightAt(px, pz)) + lift;
      for (let n = 1; n <= parts; n += 1) {
        const t = n / parts;
        const x = x1 + (x2 - x1) * t;
        const z = z1 + (z2 - z1) * t;
        const y = toY(heightAt(x, z)) + lift;
        segments.push(px, py, pz, x, y, z);
        px = x;
        py = y;
        pz = z;
      }
    }
    byColor.set(trail.c, segments);
  });

  const makeLines = (positions, color, width, order) => {
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(positions);
    const material = new LineMaterial({
      color,
      linewidth: width,
      worldUnits: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    material.userData.baseWidth = width;
    materials.push(material);
    const lines = new LineSegments2(geometry, material);
    lines.renderOrder = order;
    return lines;
  };

  // biała obwódka pod wszystkimi szlakami, potem kolory (czarny na spodzie)
  const all = [].concat(...byColor.values());
  group.add(makeLines(all, "#f6f6f1", 3.2, 1));
  ["black", "yellow", "green", "blue", "red"].forEach((color, index) => {
    const segments = byColor.get(color);
    if (segments?.length) group.add(makeLines(segments, TRAIL_LINE_COLORS[color], 1.7, 2 + index));
  });

  return { group, materials };
}

// ---------------------------------------------------------------------------
// Znaczniki
// ---------------------------------------------------------------------------

// Kolory osób celowo spoza palety szlaków (czerwony, niebieski, zielony, żółty, czarny).
const PERSON_COLORS = { mateusz: "#ef6c1a", artur: "#7b46d6" };

const FLAG_W = 0.6;
const FLAG_H = 0.36;
const FLAG_GAP = 0.05;
// Wiatr z zachodu-północnego zachodu: flagi wieją w tę samą stronę i w widoku
// startowym stoją do kamery szerokim bokiem.
const WIND_ANGLE = -0.55;

const flagGeometry = new THREE.PlaneGeometry(FLAG_W, FLAG_H, 14, 3);
flagGeometry.translate(FLAG_W / 2, -FLAG_H / 2, 0); // punkt zaczepienia: górny róg przy drzewcu

const FLAG_VERTEX_HEAD = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  float flagWave(float x) {
    return 0.6 * sin(x * 10.5 - uTime * 3.1 + uPhase) + 0.4 * sin(x * 4.8 - uTime * 1.9 + uPhase * 1.7);
  }
  float flagSlope(float x) {
    return 0.6 * 10.5 * cos(x * 10.5 - uTime * 3.1 + uPhase) + 0.4 * 4.8 * cos(x * 4.8 - uTime * 1.9 + uPhase * 1.7);
  }
`;

// Falowanie w shaderze: przy drzewcu płachta stoi, ku końcowi faluje mocniej.
function createFlagMaterial(color, time) {
  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: new THREE.Color(color).multiplyScalar(0.22),
    roughness: 0.85,
    side: THREE.DoubleSide,
    transparent: true,
  });
  material.userData.phase = Math.random() * Math.PI * 2;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.uPhase = { value: material.userData.phase };
    shader.vertexShader = FLAG_VERTEX_HEAD + shader.vertexShader
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
  float flagT = clamp(position.x / ${FLAG_W.toFixed(3)}, 0.0, 1.0);
  objectNormal = normalize(vec3(-flagSlope(position.x) * 0.04 * flagT, 0.0, 1.0));`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
  transformed.z += flagWave(position.x) * 0.04 * flagT;
  transformed.y -= 0.025 * flagT * flagT;`,
      );
  };
  material.customProgramCacheKey = () => "tkt-flag";
  return material;
}

// ---------------------------------------------------------------------------
// Scena
// ---------------------------------------------------------------------------

const HOME_AZIMUTH = 0.55; // od północnego wschodu: długa bryła układa się po przekątnej kadru
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export async function createAtlas({ container, places, whoReached, describe, onSelect, onHover }) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [terrainData, osm] = await Promise.all([loadTerrain(), loadOsm()]);
  const { heightAt } = terrainData;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // cienie liczymy raz — poruszają się tylko flagi
  renderer.shadowMap.needsUpdate = true;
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

  const { mesh: terrain, plinth } = createTerrain(terrainData, createWaterTexture(osm));
  scene.add(terrain, plinth);

  const trails = createTrails(osm, heightAt);
  scene.add(trails.group);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.ShadowMaterial({ color: "#3a4035", opacity: 0.16 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = PLINTH_Y - 0.002;
  ground.receiveShadow = true;
  scene.add(ground);

  // --- znaczniki ---
  const flagTime = { value: 0 };
  const flagMeshes = [];
  const windDirection = new THREE.Vector3(Math.cos(WIND_ANGLE), 0, -Math.sin(WIND_ANGLE));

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
      // jedna flaga na osobę, jedna pod drugą na wspólnym drzewcu
      const poleHeight = 0.75 + reached.length * (FLAG_H + FLAG_GAP);
      const pole = new THREE.Mesh(poleGeometry, poleMaterial);
      pole.scale.y = poleHeight;
      pole.castShadow = true;
      group.add(pole);

      const flags = new THREE.Group();
      flags.position.y = poleHeight;
      flags.rotation.y = WIND_ANGLE;
      group.add(flags);

      pin.flags = [];
      reached.forEach((person, index) => {
        const flag = new THREE.Mesh(flagGeometry, createFlagMaterial(PERSON_COLORS[person], flagTime));
        flag.position.set(0.02, -index * (FLAG_H + FLAG_GAP), 0);
        flag.userData.placeId = place.id;
        flags.add(flag);
        pin.flags.push(flag);
        flagMeshes.push(flag);
      });

      pin.flagGroup = flags;
      pin.anchor.y = surface + poleHeight;
      pin.pick = new THREE.Vector3(x, surface + poleHeight - FLAG_H / 2, z).addScaledVector(windDirection, FLAG_W / 2);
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
  const regionLabels = [];
  REGION_LABELS.forEach((label) => {
    const element = document.createElement("div");
    element.className = label.town ? "map-place map-place--town" : "map-place";
    element.textContent = label.text;
    const object = new CSS2DObject(element);
    const x = toX(label.at[1]);
    const z = toZ(label.at[0]);
    object.position.set(x, toY(heightAt(x, z)) + (label.town ? 0.25 : 1.4), z);
    scene.add(object);
    regionLabels.push(object);
  });

  // Szczyty-punkty orientacyjne: trójkąt na wierzchołku i podpis nad nim.
  LANDMARK_PEAKS.forEach((peak) => {
    const element = document.createElement("div");
    element.className = "map-peak";
    const name = document.createElement("span");
    name.textContent = peak.name;
    const height = document.createElement("small");
    height.textContent = `${peak.height} m`;
    element.append(name, height);
    const object = new CSS2DObject(element);
    object.center.set(0.5, 1);
    const x = toX(peak.at[1]);
    const z = toZ(peak.at[0]);
    object.position.set(x, toY(heightAt(x, z)) + 0.05, z);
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
  controls.maxDistance = 220;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = 1.3;
  controls.screenSpacePanning = false;
  controls.zoomToCursor = true;

  let width = 1;
  let height = 1;
  let needsRender = true;
  let tween = null;
  // Dopóki nikt nie ruszył kamery, widok startowy podąża za rozmiarem kontenera.
  let atHome = true;

  // Najmniejsza odległość, z której cała makieta mieści się w kadrze.
  const corners = [];
  [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => [PLINTH_Y, toY(2400)].forEach((y) => {
    corners.push(new THREE.Vector3((sx * WIDTH) / 2, y, (sz * DEPTH) / 2));
  })));
  const probe = new THREE.PerspectiveCamera();

  function fitDistance(target, direction, marginX, marginY = marginX) {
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
        return Math.abs(p.x) <= marginX && Math.abs(p.y) <= marginY;
      });
      if (fits) high = mid;
      else low = mid;
    }
    return high;
  }

  // Przesuwa cel kamery tak, by rzut całej bryły wypadł na środku kadru.
  function centerOnModel(target, direction, distance) {
    probe.copy(camera);
    probe.position.copy(target).addScaledVector(direction, distance);
    probe.lookAt(target);
    probe.updateMatrixWorld();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    corners.forEach((corner) => {
      const p = corner.clone().project(probe);
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    });
    const halfHeight = distance * Math.tan(THREE.MathUtils.degToRad(probe.fov / 2));
    const right = new THREE.Vector3().setFromMatrixColumn(probe.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(probe.matrixWorld, 1);
    target.addScaledVector(right, ((minX + maxX) / 2) * halfHeight * probe.aspect);
    target.addScaledVector(up, ((minY + maxY) / 2) * halfHeight);
  }

  function framedView(azimuth, narrow) {
    const target = new THREE.Vector3(0, 1.8, 0);
    const direction = viewDirection(azimuth, 0.62);
    // W pionie zostawiamy miejsce na legendę u góry i podpis u dołu.
    let distance = fitDistance(target, direction, 0.96, 0.8);
    for (let pass = 0; pass < 3; pass += 1) {
      centerOnModel(target, direction, distance);
      distance = fitDistance(target, direction, 0.96, 0.8);
    }
    // Na wąskim ekranie cała bryła byłaby maleńka — kadrujemy środek pasma.
    if (narrow) distance = fitDistance(target, direction, 1.5);
    return { target, position: target.clone().addScaledVector(direction, distance), distance };
  }

  // Kąt patrzenia dobrany do proporcji kadru: w wyższym kadrze pasmo
  // ustawia się bardziej ukośnie i wypełnia go lepiej.
  function homeView() {
    const narrow = width / height < 0.9;
    if (narrow) return framedView(HOME_AZIMUTH, true);
    let best = null;
    for (let azimuth = HOME_AZIMUTH; azimuth <= 0.95; azimuth += 0.1) {
      const view = framedView(azimuth, false);
      if (!best || view.distance < best.distance * 0.97) best = view;
    }
    return best;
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
    atHome = false;
    resetButtonUpdate();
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
    atHome = false;
    resetButtonUpdate();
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
      const scale = active ? 1.35 : 1;
      if (pin.flagGroup) {
        pin.flagGroup.scale.setScalar(scale);
        pin.flags.forEach((flag) => {
          flag.material.opacity = dimmed ? 0.2 : 1;
          flag.material.depthWrite = !dimmed;
        });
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
    const flags = flagMeshes.filter((flag) => !visibleIds || visibleIds.has(flag.userData.placeId));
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
    resetButton.hidden = atHome;
  }

  function reset() {
    const home = homeView();
    select(null, { fly: false });
    flyTo(home.target, home.position);
    atHome = true;
    resetButtonUpdate();
  }

  // --- rozmiar i pętla ---
  function resize() {
    width = Math.max(1, container.clientWidth);
    height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = `${width}px`;
    renderer.domElement.style.height = `${height}px`;
    labelRenderer.setSize(width, height);
    trails.materials.forEach((material) => material.resolution.set(width, height));
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    needsRender = true;

    if (atHome && tween == null && camera.position.lengthSq() > 0) {
      const home = homeView();
      controls.target.copy(home.target);
      camera.position.copy(home.position);
    } else if (atHome && tween) {
      const home = homeView();
      tween.toTarget.copy(home.target);
      tween.toPosition.copy(home.position);
    }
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

  const waving = !reducedMotion;
  let lastWave = 0;
  let mapOnScreen = true;
  new IntersectionObserver(([entry]) => {
    mapOnScreen = entry.isIntersecting;
  }).observe(container);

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

    // w widoku ogólnym szlaki cieńsze, z bliska grubsze
    const zoom = THREE.MathUtils.clamp((70 - camera.position.distanceTo(controls.target)) / 45, 0, 1);
    const widthScale = 0.6 + zoom * 0.65;
    trails.materials.forEach((material) => {
      material.linewidth = material.userData.baseWidth * widthScale;
    });

    // nazwy regionów tylko w widoku ogólnym — z bliska wchodziłyby w teren
    const showRegions = camera.position.distanceTo(controls.target) > 40;
    if (regionLabels[0] && regionLabels[0].visible !== showRegions) {
      regionLabels.forEach((object) => { object.visible = showRegions; });
      needsRender = true;
    }

    // flagi falują tylko, gdy makietę widać; ok. 30 klatek na sekundę wystarcza
    if (waving && mapOnScreen && flagMeshes.length && now - lastWave > 32) {
      flagTime.value = now / 1000;
      lastWave = now;
      needsRender = true;
    }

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
    hasTrails: trails.materials.length > 0,
    setTrailsVisible(visible) {
      trails.group.visible = visible;
      needsRender = true;
    },
    bindResetButton(button) {
      resetButton = button;
      button.addEventListener("click", reset);
      resetButtonUpdate();
    },
  };
}
