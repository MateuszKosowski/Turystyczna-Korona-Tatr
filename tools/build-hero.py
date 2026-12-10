"""Buduje szczegółowy wycinek terenu do sceny 3D na górze strony głównej:
kocioł Morskiego Oka z Rysami.

Źródło jak w build-terrain.py (Terrain Tiles, format Terrarium), ale kafle
z większym przybliżeniem (ok. 15 m na punkt siatki). Stawy z osm.json.
Wynik trafia do assets/terrain/:
  rysy.bin   — Uint16 little-endian, wysokość w decymetrach, wiersze od północy
  rysy.json  — granice, wymiary siatki, stawy (dł., szer. ×100000 względem granic)

Uruchomienie (z katalogu projektu):  py tools/build-hero.py
Wymaga: Pillow, numpy. Pobrane kafle są buforowane w tools/.cache/.
"""

import importlib.util
import json
import math
import pathlib

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "terrain"

spec = importlib.util.spec_from_file_location("build_terrain", ROOT / "tools" / "build-terrain.py")
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)

BOUNDS = {"west": 20.030, "east": 20.128, "south": 49.152, "north": 49.214}
ZOOM = 13
COLS = 440
SCALE = 100000


def build_grid():
    base.ZOOM = ZOOM  # load_tile czyta ZOOM z modułu
    px_w, px_n = base.lonlat_to_pixel(BOUNDS["west"], BOUNDS["north"], ZOOM)
    px_e, px_s = base.lonlat_to_pixel(BOUNDS["east"], BOUNDS["south"], ZOOM)
    tx0, ty0 = int(px_w // 256), int(px_n // 256)
    tx1, ty1 = int(px_e // 256), int(px_s // 256)

    mosaic = np.zeros(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256))
    for ty in range(ty0, ty1 + 1):
        for tx in range(tx0, tx1 + 1):
            tile = base.load_tile(tx, ty)
            mosaic[(ty - ty0) * 256:(ty - ty0 + 1) * 256, (tx - tx0) * 256:(tx - tx0 + 1) * 256] = tile

    km_per_lon = math.cos(math.radians((BOUNDS["north"] + BOUNDS["south"]) / 2)) * 111.32
    width_km = (BOUNDS["east"] - BOUNDS["west"]) * km_per_lon
    depth_km = (BOUNDS["north"] - BOUNDS["south"]) * 111.2
    rows = round(COLS * depth_km / width_km)

    lons = np.linspace(BOUNDS["west"], BOUNDS["east"], COLS)
    lats = np.linspace(BOUNDS["north"], BOUNDS["south"], rows)
    gx = np.empty(COLS)
    gy = np.empty(rows)
    for i, lon in enumerate(lons):
        gx[i] = base.lonlat_to_pixel(lon, BOUNDS["north"], ZOOM)[0] - tx0 * 256 - 0.5
    for j, lat in enumerate(lats):
        gy[j] = base.lonlat_to_pixel(BOUNDS["west"], lat, ZOOM)[1] - ty0 * 256 - 0.5
    x0 = np.floor(gx).astype(int)
    y0 = np.floor(gy).astype(int)
    fx = (gx - x0)[None, :]
    fy = (gy - y0)[:, None]
    a = mosaic[np.ix_(y0, x0)]
    b = mosaic[np.ix_(y0, x0 + 1)]
    c = mosaic[np.ix_(y0 + 1, x0)]
    d = mosaic[np.ix_(y0 + 1, x0 + 1)]
    grid = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy
    return grid, rows


def lakes_in_bounds():
    osm = json.loads((OUT / "osm.json").read_text(encoding="utf-8"))
    ob, scale = osm["bounds"], osm["scale"]
    result = []
    for lake in osm["lakes"]:
        packed = lake["p"]
        points = []
        for k in range(0, len(packed), 2):
            lon = ob["west"] + packed[k] / scale
            lat = ob["south"] + packed[k + 1] / scale
            points.append((lon, lat))
        if not any(
            BOUNDS["west"] <= lon <= BOUNDS["east"] and BOUNDS["south"] <= lat <= BOUNDS["north"]
            for lon, lat in points
        ):
            continue
        flat = []
        for lon, lat in points:
            flat += [round((lon - BOUNDS["west"]) * SCALE), round((lat - BOUNDS["south"]) * SCALE)]
        result.append(flat)
    return result


def main():
    grid, rows = build_grid()
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "rysy.bin").write_bytes(np.clip(np.round(grid * 10), 0, 65535).astype("<u2").tobytes())
    meta = {
        "bounds": BOUNDS,
        "cols": COLS,
        "rows": rows,
        "units": "decymetry, Uint16 LE, wiersze od północy",
        "minMeters": round(float(grid.min()), 1),
        "maxMeters": round(float(grid.max()), 1),
        "source": "Terrain Tiles (Mapzen, AWS Open Data): SRTM, EU-DEM i inne; stawy: © autorzy OpenStreetMap",
        "zoom": ZOOM,
        "scale": SCALE,
        "lakes": lakes_in_bounds(),
    }
    (OUT / "rysy.json").write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print({k: v for k, v in meta.items() if k != "lakes"}, "stawów:", len(meta["lakes"]))


if __name__ == "__main__":
    main()
