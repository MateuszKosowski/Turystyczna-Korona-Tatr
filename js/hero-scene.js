// Scena 3D na górze strony głównej: kocioł Morskiego Oka z Rysami.
// Teren: prawdziwy model wysokości (tools/build-hero.py → assets/terrain/rysy.*).
// Na starcie płaska mapa warstwicowa wyrasta w bryłę, potem kamera sama, powoli
// kołysze się nad kotłem. Bez sterowania myszą. Gdy coś zawiedzie (brak WebGL,
// brak danych), zostaje rysunek SVG, który jest w HTML.
import * as THREE from "three";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";

const DATA_URL = new URL("../assets/terrain/", import.meta.url);
const EXAG = 1.4; // przewyższenie — z bliska wystarczy niewielkie
const RISE_SECONDS = 2.8;
const SWAY = 0.26; // rad, wychylenie kamery w lewo i prawo
const SWAY_PERIOD = 56; // s
const FPS_IDLE = 30;

const PEAKS = [{ name: "Rysy", height: 2503, at: [49.17932, 20.08846], index: "01" }];
const LAKES = [{ name: "Morskie Oko", at: [49.1972, 20.0713] }];

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

async function loadData() {
  const [meta, buffer] = await Promise.all([
    fetch(new URL("rysy.json", DATA_URL)).then((r) => {
      if (!r.ok) throw new Error(`rysy.json: ${r.status}`);
      return r.json();
    }),
    fetch(new URL("rysy.bin", DATA_URL)).then((r) => {
      if (!r.ok) throw new Error(`rysy.bin: ${r.status}`);
      return r.arrayBuffer();
    }),
  ]);
  const view = new DataView(buffer);
  const heights = new Float32Array(meta.cols * meta.rows);
  for (let k = 0; k < heights.length; k += 1) heights[k] = view.getUint16(k * 2, true) / 10;
  return { meta, heights };
}

function geography(meta) {
  const { west, east, south, north } = meta.bounds;
  const kmLon = Math.cos(THREE.MathUtils.degToRad((north + south) / 2)) * 111.32;
  const kmLat = 111.2;
  const width = (east - west) * kmLon;
  const depth = (north - south) * kmLat;
  const lonC = (west + east) / 2;
  const latC = (south + north) / 2;
  return {
    width,
    depth,
    toX: (lon) => (lon - lonC) * kmLon,
    toZ: (lat) => -(lat - latC) * kmLat, // północ = -z
    toY: (meters) => (meters / 1000) * EXAG,
  };
}

function createLakeTexture(meta, geo) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = Math.round(1024 * (geo.depth / geo.width));
  const ctx = canvas.getContext("2d");
  const { west, south } = meta.bounds;
  const sx = canvas.width / geo.width;
  const sz = canvas.height / geo.depth;
  ctx.fillStyle = "#2f6470";
  ctx.strokeStyle = "#8fc3c9";
  ctx.lineWidth = 1.4;
  ctx.lineJoin = "round";
  meta.lakes.forEach((packed) => {
    ctx.beginPath();
    for (let k = 0; k < packed.length; k += 2) {
      const x = geo.toX(west + packed[k] / meta.scale) + geo.width / 2;
      const z = geo.toZ(south + packed[k + 1] / meta.scale) + geo.depth / 2;
      if (k === 0) ctx.moveTo(x * sx, z * sz);
      else ctx.lineTo(x * sx, z * sz);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 8;
  return texture;
}

function createTerrain({ meta, heights }, geo, uniforms) {
  const { cols, rows } = meta;
  const positions = new Float32Array(cols * rows * 3);
  for (let j = 0; j < rows; j += 1) {
    const z = -geo.depth / 2 + (j / (rows - 1)) * geo.depth;
    for (let i = 0; i < cols; i += 1) {
      const k = j * cols + i;
      positions[k * 3] = -geo.width / 2 + (i / (cols - 1)) * geo.width;
      positions[k * 3 + 1] = geo.toY(heights[k]);
      positions[k * 3 + 2] = z;
    }
  }

  // Trójkąty od południa (z tyłu kadru) ku północy (przodu): przy kamerze od
  // północy rysują się od najdalszych, więc wygaszone brzegi mieszają się
  // z terenem za nimi, a nie z tłem.
  const indices = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let n = 0;
  for (let j = rows - 2; j >= 0; j -= 1) {
    for (let i = 0; i < cols - 1; i += 1) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.set([a, c, b, b, c, d], n);
      n += 6;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, transparent: true });
  const base = geo.toY(meta.minMeters).toFixed(4);
  const half = `vec2(${(geo.width / 2).toFixed(4)}, ${(geo.depth / 2).toFixed(4)})`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      uniform float uRise;
      varying float vAlt;
      varying float vUp;
      varying vec2 vPos;
    ` + shader.vertexShader
      .replace(
        "#include <beginnormal_vertex>",
        `vec3 objectNormal = normalize(vec3(normal.x * uRise, normal.y, normal.z * uRise));
#ifdef USE_TANGENT
  vec3 objectTangent = vec3(tangent.xyz);
#endif`,
      )
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed = vec3(position);
  transformed.y = mix(${base}, position.y, uRise);
  vAlt = position.y;
  vUp = normal.y;
  vPos = position.xz / ${half};`,
      );
    shader.fragmentShader = `
      uniform sampler2D uLakes;
      uniform vec3 uForest;
      uniform vec3 uDwarf;
      uniform vec3 uAlpine;
      uniform vec3 uRock;
      uniform vec3 uContour;
      varying float vAlt;
      varying float vUp;
      varying vec2 vPos;

      float contourLine(float value, float width) {
        float w = fwidth(value);
        float dist = abs(fract(value - 0.5) - 0.5);
        float line = 1.0 - smoothstep(w * (width - 0.5), w * (width + 0.5), dist);
        return line * (1.0 - smoothstep(0.2, 0.45, w));
      }
    ` + shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
  float altM = vAlt / ${EXAG.toFixed(2)} * 1000.0;
  vec3 tint = mix(uForest, uDwarf, smoothstep(1450.0, 1600.0, altM));
  tint = mix(tint, uAlpine, smoothstep(1750.0, 1900.0, altM));
  tint = mix(tint, uRock, smoothstep(1950.0, 2200.0, altM));
  tint = mix(tint, uRock, smoothstep(0.8, 0.55, vUp) * 0.8);
  float minor = contourLine(altM / 50.0, 0.7);
  float major = contourLine(altM / 250.0, 0.9);
  tint = mix(tint, uContour, max(minor * 0.24, major * 0.5));
  vec4 lake = texture2D(uLakes, vPos * 0.5 + 0.5);
  tint = mix(tint, lake.rgb, lake.a);
  diffuseColor.rgb = tint;
  // brzegi wycinka rozpływają się w tle strony
  float edge = length(vPos * vec2(1.0, ${(geo.depth / Math.min(geo.width, geo.depth)).toFixed(4)}));
  diffuseColor.a = 1.0 - smoothstep(0.62, 0.97, edge);
  if (diffuseColor.a < 0.01) discard;`,
    );
  };

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function heightAt({ meta, heights }, geo, x, z) {
  const { cols, rows } = meta;
  const gx = THREE.MathUtils.clamp(((x + geo.width / 2) / geo.width) * (cols - 1), 0, cols - 1.001);
  const gz = THREE.MathUtils.clamp(((z + geo.depth / 2) / geo.depth) * (rows - 1), 0, rows - 1.001);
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

function peakLabel(peak) {
  const element = document.createElement("div");
  element.className = "hero-peak";
  element.innerHTML = `
    <span class="hero-peak-card">
      <span>${peak.index}</span>
      <strong>${peak.name}</strong>
      <small>${peak.height} m n.p.m.</small>
    </span>`;
  return new CSS2DObject(element);
}

function lakeLabel(lake) {
  const element = document.createElement("div");
  element.className = "hero-lake";
  element.textContent = lake.name;
  return new CSS2DObject(element);
}

async function start(visual) {
  const stage = document.createElement("div");
  stage.className = "hero-stage";
  visual.prepend(stage);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  } catch (error) {
    stage.remove();
    throw error;
  }

  const data = await loadData();
  const geo = geography(data.meta);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.append(renderer.domElement);

  const labels = new CSS2DRenderer();
  labels.domElement.className = "hero-labels";
  stage.after(labels.domElement); // poza maską płótna

  const scene = new THREE.Scene();
  const uniforms = {
    uRise: { value: 0 },
    uLakes: { value: createLakeTexture(data.meta, geo) },
    uForest: { value: new THREE.Color("#1d372c") },
    uDwarf: { value: new THREE.Color("#2b4a3b") },
    uAlpine: { value: new THREE.Color("#4d6153") },
    uRock: { value: new THREE.Color("#7d8780") },
    uContour: { value: new THREE.Color("#d3a36b") },
  };
  scene.add(createTerrain(data, geo, uniforms));

  // w głębi teren gaśnie w kolorze tła strony
  scene.fog = new THREE.Fog("#09110f", 10, 30);
  scene.add(new THREE.HemisphereLight("#c7d7cf", "#0a1310", 0.6));
  // popołudniowe słońce od zachodu, trochę z północy: ściany kotła w półcieniu
  const sun = new THREE.DirectionalLight("#ffdcb0", 3.1);
  sun.position.set(-7, 5.5, -2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 25 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);

  const baseY = geo.toY(data.meta.minMeters);
  const markers = [];
  PEAKS.forEach((peak) => {
    const label = peakLabel(peak);
    const x = geo.toX(peak.at[1]);
    const z = geo.toZ(peak.at[0]);
    label.center.set(0.5, 1);
    markers.push({ label, x, z, y: geo.toY(peak.height) });
    scene.add(label);
  });
  LAKES.forEach((lake) => {
    const label = lakeLabel(lake);
    const x = geo.toX(lake.at[1]);
    const z = geo.toZ(lake.at[0]);
    label.center.set(0.5, 0.5);
    markers.push({ label, x, z, y: geo.toY(heightAt(data, geo, x, z)) + 0.02 });
    scene.add(label);
  });

  // Kamera od północy, nad Morskim Okiem, patrzy na Rysy.
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  const target = new THREE.Vector3(0.15, geo.toY(1750), -0.1);
  const ELEVATION = 0.5; // rad nad poziomem
  const BASE_AZIMUTH = -0.12; // 0 = dokładnie z północy; ujemne = trochę z zachodu
  let fitDistance = 12;

  function resize() {
    const { clientWidth: w, clientHeight: h } = stage;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    labels.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // promień widocznej (niewygaszonej) części wycinka
    const radius = Math.min(geo.width, geo.depth) / 2 * 0.8;
    const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
    const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
    const byWidth = radius / Math.tan(hHalf);
    const byHeight = (radius * Math.sin(ELEVATION) + geo.toY(700)) / Math.tan(vHalf);
    fitDistance = Math.max(byWidth, byHeight) * 1.08;
    scene.fog.near = fitDistance * 0.85;
    scene.fog.far = fitDistance * 2.1;
  }

  let elapsed = reduceMotion.matches ? 1000 : 0;
  const ease = (t) => 1 - Math.pow(1 - t, 3);

  function place(time) {
    const intro = ease(THREE.MathUtils.clamp(time / RISE_SECONDS, 0, 1));
    const rise = ease(THREE.MathUtils.clamp((time - 0.25) / RISE_SECONDS, 0, 1));
    uniforms.uRise.value = rise;
    const sway = reduceMotion.matches ? 0 : SWAY * Math.sin((time / SWAY_PERIOD) * Math.PI * 2);
    const azimuth = BASE_AZIMUTH + sway + (1 - intro) * 0.35;
    const elevation = ELEVATION + (1 - intro) * 0.45; // z góry, jak mapa, potem w dół
    const distance = fitDistance * (1 + (1 - intro) * 0.12);
    camera.position.set(
      target.x + distance * Math.cos(elevation) * Math.sin(azimuth),
      target.y + distance * Math.sin(elevation),
      target.z - distance * Math.cos(elevation) * Math.cos(azimuth),
    );
    camera.lookAt(target);
    markers.forEach(({ label, x, y, z }) => label.position.set(x, THREE.MathUtils.lerp(baseY, y, rise), z));
    visual.classList.toggle("is-risen", rise > 0.97);
    return rise;
  }

  // Cienie liczymy, dopóki teren rośnie; potem rusza się tylko kamera.
  renderer.shadowMap.autoUpdate = false;
  let shadowsDone = false;

  function render() {
    const rise = place(elapsed);
    renderer.shadowMap.needsUpdate = !shadowsDone;
    if (rise >= 1) shadowsDone = true;
    renderer.render(scene, camera);
    labels.render(scene, camera);
  }

  // Animacja tylko, gdy hero jest na ekranie i karta jest widoczna.
  let visible = true;
  let frame = 0;
  let last = 0;
  let lastDraw = 0;
  function loop(now) {
    frame = 0;
    if (!visible || document.hidden || reduceMotion.matches) return;
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    elapsed += dt;
    const settling = elapsed < RISE_SECONDS + 0.6;
    if (settling || now - lastDraw >= 1000 / FPS_IDLE - 2) {
      lastDraw = now;
      render();
    }
    frame = requestAnimationFrame(loop);
  }
  function wake() {
    if (frame || reduceMotion.matches) return;
    last = 0;
    frame = requestAnimationFrame(loop);
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
  }).observe(visual);
  document.addEventListener("visibilitychange", wake);
  reduceMotion.addEventListener("change", () => {
    if (reduceMotion.matches) elapsed = Math.max(elapsed, RISE_SECONDS + 1);
    render();
    wake();
  });
  new ResizeObserver(() => {
    resize();
    render();
  }).observe(stage);

  resize();
  render();
  visual.classList.add("is-live");
  wake();
}

const visual = document.querySelector("[data-hero-visual]");
if (visual) {
  start(visual).catch((error) => {
    console.warn("Scena 3D w nagłówku niedostępna, zostaje rysunek:", error);
    visual.querySelector(".hero-stage")?.remove();
    visual.querySelector(".hero-labels")?.remove();
    visual.classList.add("is-fallback");
  });
}
