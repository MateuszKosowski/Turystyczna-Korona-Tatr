"""Pobiera z OpenStreetMap szlaki turystyczne i zbiorniki wodne dla makiety.

Wynik: assets/terrain/osm.json
  trails — linie szlaków: {"c": kolor, "p": [x0, y0, x1, y1, ...]}
  lakes  — wielokąty stawów: {"n": nazwa, "p": [x0, y0, ...]}
Współrzędne są liczbami całkowitymi: (dł. - west) * 1e5 oraz (szer. - south) * 1e5.

Dane © autorzy OpenStreetMap, licencja ODbL — na stronie musi być atrybucja.
Uruchomienie (z katalogu projektu):  py tools/build-osm.py
"""

import json
import math
import pathlib
import time
import urllib.parse
import urllib.request

BOUNDS = {"west": 19.62, "east": 20.27, "south": 49.135, "north": 49.305}
BBOX = f'{BOUNDS["south"]},{BOUNDS["west"]},{BOUNDS["north"]},{BOUNDS["east"]}'
SERVERS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
TRAIL_COLORS = ["red", "blue", "green", "yellow", "black"]  # kolejność = pierwszeństwo na wspólnych odcinkach
MIN_LAKE_M2 = 4000
SIMPLIFY_M = 8

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / "tools" / ".cache"
OUT = ROOT / "assets" / "terrain" / "osm.json"

KM_LON = math.cos(math.radians(49.22)) * 111320
KM_LAT = 111200


def overpass(name, query):
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / f"{name}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    body = urllib.parse.urlencode({"data": query}).encode()
    for attempt in range(6):
        for url in SERVERS:
            try:
                request = urllib.request.Request(url, data=body, headers={"User-Agent": "tkt-terrain-builder"})
                with urllib.request.urlopen(request, timeout=200) as response:
                    text = response.read().decode("utf-8")
                data = json.loads(text)
                path.write_text(text, encoding="utf-8")
                return data
            except Exception as error:  # serwery Overpass bywają przeciążone
                print(f"{url}: {error}")
        time.sleep(10 * (attempt + 1))
    raise SystemExit("Overpass nie odpowiada — spróbuj później.")


def trail_color(tags):
    symbol = tags.get("osmc:symbol", "")
    candidates = [symbol.split(":")[0], tags.get("colour", "")]
    for value in candidates:
        value = value.strip().lower()
        if value in TRAIL_COLORS:
            return value
    return None


def to_xy(lon, lat):
    return ((lon - BOUNDS["west"]) * KM_LON, (lat - BOUNDS["south"]) * KM_LAT)


def simplify(points, tolerance):
    """Douglas–Peucker na punktach (lon, lat), tolerancja w metrach."""
    if len(points) < 3:
        return points
    xy = [to_xy(*p) for p in points]

    # Linia zamknięta (staw, pętla szlaku): bez podziału cała by się zapadła,
    # bo odcinek bazowy start–koniec ma zerową długość.
    if math.dist(xy[0], xy[-1]) < 0.5:
        far = max(range(len(xy)), key=lambda i: math.dist(xy[0], xy[i]))
        if 0 < far < len(points) - 1:
            return simplify(points[: far + 1], tolerance)[:-1] + simplify(points[far:], tolerance)

    def rdp(start, end, keep):
        ax, ay = xy[start]
        bx, by = xy[end]
        dx, dy = bx - ax, by - ay
        length = math.hypot(dx, dy) or 1e-9
        best, index = 0.0, None
        for i in range(start + 1, end):
            px, py = xy[i]
            distance = abs(dy * (px - ax) - dx * (py - ay)) / length
            if distance > best:
                best, index = distance, i
        if index is not None and best > tolerance:
            rdp(start, index, keep)
            keep.add(index)
            rdp(index, end, keep)

    keep = {0, len(points) - 1}
    rdp(0, len(points) - 1, keep)
    return [points[i] for i in sorted(keep)]


def polygon_area(points):
    xy = [to_xy(*p) for p in points]
    return abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(xy, xy[1:] + xy[:1]))) / 2


def pack(points):
    out = []
    for lon, lat in points:
        out += [round((lon - BOUNDS["west"]) * 1e5), round((lat - BOUNDS["south"]) * 1e5)]
    return out


def build_trails():
    data = overpass(
        "osm-trails",
        f'[out:json][timeout:180];rel["route"="hiking"]({BBOX})->.r;.r out tags;'
        f'rel["route"="hiking"]({BBOX});way(r);out geom;',
    )
    relations = [e for e in data["elements"] if e["type"] == "relation"]
    ways = {e["id"]: e for e in data["elements"] if e["type"] == "way"}

    # ponowne zapytanie o członków relacji, bo "out tags" ich nie zwraca
    members = overpass(
        "osm-trail-members",
        f'[out:json][timeout:180];rel["route"="hiking"]({BBOX});out body;',
    )
    way_colors = {}
    for relation in members["elements"]:
        color = trail_color(relation.get("tags", {}))
        if not color:
            continue
        for member in relation.get("members", []):
            if member["type"] == "way":
                way_colors.setdefault(member["ref"], set()).add(color)

    trails = []
    for way_id, colors in way_colors.items():
        way = ways.get(way_id)
        if not way or "geometry" not in way:
            continue
        color = min(colors, key=TRAIL_COLORS.index)
        points = [(g["lon"], g["lat"]) for g in way["geometry"]]
        for run in clip(points):
            run = simplify(run, SIMPLIFY_M)
            if len(run) >= 2:
                trails.append({"c": color, "p": pack(run)})
    counts = {c: sum(1 for t in trails if t["c"] == c) for c in TRAIL_COLORS}
    print(f"szlaki: {len(relations)} relacji, {len(trails)} odcinków {counts}")
    return trails


def inside(point):
    lon, lat = point
    return BOUNDS["west"] < lon < BOUNDS["east"] and BOUNDS["south"] < lat < BOUNDS["north"]


def clip(points):
    """Dzieli linię na fragmenty leżące wewnątrz granic makiety."""
    runs, current = [], []
    for point in points:
        if inside(point):
            current.append(point)
        elif current:
            runs.append(current)
            current = []
    if current:
        runs.append(current)
    return runs


def build_lakes():
    data = overpass(
        "osm-water",
        f'[out:json][timeout:180];(way["natural"="water"]["water"!~"river|stream|canal"]({BBOX}););out geom;',
    )
    lakes = []
    for way in data["elements"]:
        geometry = way.get("geometry")
        if not geometry or len(geometry) < 4:
            continue
        points = [(g["lon"], g["lat"]) for g in geometry]
        if polygon_area(points) < MIN_LAKE_M2:
            continue
        points = simplify(points, 4)
        lakes.append({"n": way.get("tags", {}).get("name", ""), "p": pack(points)})
    print(f"zbiorniki: {len(lakes)}")
    return lakes


def main():
    result = {
        "bounds": BOUNDS,
        "scale": 1e5,
        "source": "© autorzy OpenStreetMap (ODbL)",
        "trails": build_trails(),
        "lakes": build_lakes(),
    }
    OUT.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"zapisano {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
