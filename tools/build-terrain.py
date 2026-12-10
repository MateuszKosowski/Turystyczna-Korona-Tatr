"""Buduje siatkę wysokości Tatr dla makiety na stronie głównej.

Źródło: Terrain Tiles (Mapzen / AWS Open Data, format Terrarium),
oparte m.in. na SRTM i EU-DEM. Wynik trafia do assets/terrain/:
  tatry.bin  — Uint16 little-endian, wysokość w decymetrach, wiersze od północy
  tatry.json — granice, wymiary siatki, zakres wysokości, źródło danych

Uruchomienie (z katalogu projektu):  py tools/build-terrain.py
Wymaga: Pillow, numpy. Pobrane kafle są buforowane w tools/.cache/.
"""

import io
import json
import math
import pathlib
import urllib.request

import numpy as np
from PIL import Image

BOUNDS = {"west": 19.62, "east": 20.27, "south": 49.135, "north": 49.305}
ZOOM = 12
COLS = 640  # liczba punktów siatki wschód–zachód
TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / "tools" / ".cache"
OUT = ROOT / "assets" / "terrain"


def lonlat_to_pixel(lon, lat, zoom):
    n = 2 ** zoom * 256
    x = (lon + 180.0) / 360.0 * n
    lat_r = math.radians(lat)
    y = (1.0 - math.log(math.tan(lat_r) + 1.0 / math.cos(lat_r)) / math.pi) / 2.0 * n
    return x, y


def load_tile(x, y):
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / f"{ZOOM}-{x}-{y}.png"
    if not path.exists():
        url = TILE_URL.format(z=ZOOM, x=x, y=y)
        request = urllib.request.Request(url, headers={"User-Agent": "tkt-terrain-builder"})
        with urllib.request.urlopen(request, timeout=30) as response:
            path.write_bytes(response.read())
    rgb = np.asarray(Image.open(io.BytesIO(path.read_bytes())).convert("RGB"), dtype=np.float64)
    # Terrarium: wysokość = R*256 + G + B/256 - 32768
    return rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768


def main():
    px_w, px_n = lonlat_to_pixel(BOUNDS["west"], BOUNDS["north"], ZOOM)
    px_e, px_s = lonlat_to_pixel(BOUNDS["east"], BOUNDS["south"], ZOOM)
    tx0, ty0 = int(px_w // 256), int(px_n // 256)
    tx1, ty1 = int(px_e // 256), int(px_s // 256)

    mosaic = np.zeros(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256))
    for ty in range(ty0, ty1 + 1):
        for tx in range(tx0, tx1 + 1):
            tile = load_tile(tx, ty)
            mosaic[(ty - ty0) * 256:(ty - ty0 + 1) * 256, (tx - tx0) * 256:(tx - tx0 + 1) * 256] = tile
            print(f"kafel {tx},{ty}")

    km_per_lon = math.cos(math.radians((BOUNDS["north"] + BOUNDS["south"]) / 2)) * 111.32
    width_km = (BOUNDS["east"] - BOUNDS["west"]) * km_per_lon
    depth_km = (BOUNDS["north"] - BOUNDS["south"]) * 111.2
    rows = round(COLS * depth_km / width_km)

    lons = np.linspace(BOUNDS["west"], BOUNDS["east"], COLS)
    lats = np.linspace(BOUNDS["north"], BOUNDS["south"], rows)
    grid = np.zeros((rows, COLS))
    for j, lat in enumerate(lats):
        for i, lon in enumerate(lons):
            gx, gy = lonlat_to_pixel(lon, lat, ZOOM)
            x = gx - tx0 * 256 - 0.5
            y = gy - ty0 * 256 - 0.5
            x0, y0 = int(math.floor(x)), int(math.floor(y))
            fx, fy = x - x0, y - y0
            a = mosaic[y0, x0]
            b = mosaic[y0, x0 + 1]
            c = mosaic[y0 + 1, x0]
            d = mosaic[y0 + 1, x0 + 1]
            grid[j, i] = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "tatry.bin").write_bytes(np.clip(np.round(grid * 10), 0, 65535).astype("<u2").tobytes())
    meta = {
        "bounds": BOUNDS,
        "cols": COLS,
        "rows": rows,
        "units": "decymetry, Uint16 LE, wiersze od północy",
        "minMeters": round(float(grid.min()), 1),
        "maxMeters": round(float(grid.max()), 1),
        "source": "Terrain Tiles (Mapzen, AWS Open Data): SRTM, EU-DEM i inne",
        "zoom": ZOOM,
    }
    (OUT / "tatry.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(meta, ensure_ascii=False))


if __name__ == "__main__":
    main()
