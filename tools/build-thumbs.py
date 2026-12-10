"""Przygotowuje zdjęcia galerii: zmniejsza za duże i robi miniatury do kafelków.

Uruchom z katalogu projektu po dodaniu nowych zdjęć:

    py tools/build-thumbs.py

- zdjęcia w assets/MK/*/ i assets/AU/*/ większe niż 2560 px są zmniejszane
  na miejscu (pełnoekranowy podgląd i tak nie pokaże więcej),
- dla każdego zdjęcia powstaje miniatura 800 px w podkatalogu "miniatury"
  (np. assets/MK/Rysy Słowacja/miniatury/1.webp), używana w kafelkach galerii.

Miniatura jest tworzona od nowa tylko wtedy, gdy brakuje jej albo zdjęcie
jest nowsze. Po zmniejszeniu zdjęcia popraw jego width/height w js/main.js.
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
GALLERIES = ("MK", "AU")
MAX_PHOTO = 2560
THUMB = 800


def save_webp(image: Image.Image, path: Path, quality: int) -> None:
    temporary = path.with_name(path.name + ".tmp.webp")
    image.save(temporary, "WEBP", quality=quality, method=6)
    temporary.replace(path)


def main() -> None:
    resized = thumbs = 0

    for person in GALLERIES:
        for photo in sorted((ROOT / "assets" / person).glob("*/*.webp")):
            with Image.open(photo) as image:
                if max(image.size) > MAX_PHOTO:
                    smaller = image.convert("RGB")
                    smaller.thumbnail((MAX_PHOTO, MAX_PHOTO), Image.LANCZOS)
                    save_webp(smaller, photo, quality=86)
                    resized += 1
                    print(f"zmniejszone: {photo.relative_to(ROOT)} -> {smaller.size}")

            thumb = photo.parent / "miniatury" / photo.name
            if thumb.exists() and thumb.stat().st_mtime >= photo.stat().st_mtime:
                continue

            thumb.parent.mkdir(exist_ok=True)
            with Image.open(photo) as image:
                small = image.convert("RGB")
                small.thumbnail((THUMB, THUMB), Image.LANCZOS)
                save_webp(small, thumb, quality=80)
            thumbs += 1

    print(f"zmniejszonych zdjęć: {resized}, nowych miniatur: {thumbs}")


if __name__ == "__main__":
    main()
