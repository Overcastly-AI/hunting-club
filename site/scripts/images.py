"""The site's pictures: real captures of the app and the club admin, and the USGS aerial.

Writes site/src/img/<name>.webp (and the hero aerial as .avif too) and site/src/img/images.json,
the width and height of each, which src/images.ts reads (so no size is typed twice). Run it when
the product's look changes, with the "App screenshots" workflow's artifacts unzipped into folders:
the phone's (app-screenshots-390, 1170 x 2532 px captures at 390 dp) and the wall tablet's
(app-screenshots-tablet-1280, 1920 x 1200 px), from the same run:

    python3 site/scripts/images.py <app-screenshots-390 folder> <app-screenshots-tablet-1280 folder>

Each capture is looked up by name in whichever folder holds it.

The admin captures come from docs/redesign/shadcn-1b/after (web/scripts/shoot.ts) and the
aerial from docs/design/mockups/img/aerial-usgs.jpg (USGS The National Map orthoimagery, public
domain). Uses Pillow (with WebP and AVIF), already on the machine; nothing is added to the build.
"""

import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "site" / "src" / "img"
ADMIN = ROOT / "docs" / "redesign" / "shadcn-1b" / "after"
AERIAL = ROOT / "docs" / "design" / "mockups" / "img" / "aerial-usgs.jpg"
THEMES = ("dark", "daylight")
QUALITY = 78

# The hero phone is the home page's LCP image: a lower WebP quality keeps it near 65 KB now the
# map draws contours over the aerial (the Lighthouse mobile budget, docs/SITE_BRIEF.md).
HERO_QUALITY = 60

# The phone captures' OS status bar, in capture px: every crop of a phone capture starts at or
# below it. The captures are Android's, and the site sits beside "Join the iPhone beta", so no OS
# status bar shows (UI Director, 2026-12-18): platform-neutral until there are iOS captures, and
# no fake iOS bar.
STATUS_BAR = 88

# Crops of the app's captures: (name, capture, box in capture px, output width[, quality]).
APP = [
    # The hero phone: the map at peek from just under the status bar down.
    ("hero-app", "phone-sheet-peek-390", (0, STATUS_BAR, 1170, 2532), 608, HERO_QUALITY),
    ("tile-party", "phone-checked-in-390", (0, 1230, 1170, 1600), 1170),
    ("tile-check-in", "phone-sheet-peek-390", (0, 1642, 1170, 2364), 780),
    # Layers from its title down: the basemaps, Aerial marked Offline (the club's map pack).
    ("tile-offline", "phone-layers-390", (0, 360, 1170, 1080), 780),
    ("feature-map", "phone-checked-in-390", (0, STATUS_BAR, 1170, 1464), 780),
    ("feature-check-in", "phone-check-in-390", (0, 540, 1170, 2004), 780),
    ("feature-safety", "phone-ask-for-hand-390", (0, 1068, 1170, 2532), 780),
    ("feature-chat", "phone-chat-390", (0, STATUS_BAR, 1170, 1464), 780),
    # Log a harvest (the "log-harvest" shot, app/src/screenshot/shots.ts): the whole sheet, from a
    # strip of map above its top edge (y 627) to the bottom, so a tall phone crop, not 4:5.
    ("feature-harvests", "phone-log-harvest-390", (0, 564, 1170, 2532), 780),
    # The club map pack (the "map-pack" shot): Saved on this phone, its sheet open over the map, from
    # under the status bar to just under Download. The sheet's empty lower half is left out: on
    # /features it read as a blank white card (Overcastly Design audit, P0), and the X02 job test
    # fails on one.
    ("feature-map-pack", "phone-map-pack-390", (0, STATUS_BAR, 1170, 960), 780),
    # The clubhouse board on the wall tablet: the whole screen below the status bar.
    ("feature-board", "tablet-board-1280", (0, 48, 1920, 1200), 1280),
]
# Crops of the admin's 1280 x 800 captures.
ADMIN_CROPS = [
    # Stands and zones: the stands table (with each one's zone) beside the property map's zones.
    ("tile-admin", "shell-stands-1280", (265, 190, 1280, 483), 763),
    ("feature-roster", "shell-roster-1280", (240, 0, 1280, 650), 1040),
]


def save(image, name, width, sizes, avif=False, quality=QUALITY):
    if image.width != width:
        image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
    image = image.convert("RGB")
    image.save(OUT / f"{name}.webp", "WEBP", quality=quality, method=6)
    if avif:
        image.save(OUT / f"{name}.avif", "AVIF", quality=55)
    sizes[name] = {"width": image.width, "height": image.height}


def capture_file(app_dirs, file):
    found = [Path(d) / file for d in app_dirs if (Path(d) / file).is_file()]
    if not found:
        sys.exit(f"No {file} in {', '.join(app_dirs)}")
    return found[0]


def main(app_dirs):
    OUT.mkdir(parents=True, exist_ok=True)
    sizes = {}
    for theme in THEMES:
        for name, capture, box, width, *quality in APP:
            image = Image.open(capture_file(app_dirs, f"{capture}-{theme}.png")).crop(box)
            save(image, f"{name}-{theme}", width, sizes, quality=quality[0] if quality else QUALITY)
        for name, capture, box, width in ADMIN_CROPS:
            save(Image.open(ADMIN / f"{capture}-{theme}.png").crop(box), f"{name}-{theme}", width, sizes)
    # The hero's ground: the sample property's band of the aerial, 1600 wide.
    save(Image.open(AERIAL).crop((0, 420, 2048, 1520)), "hero-aerial", 1600, sizes, avif=True)
    (OUT / "images.json").write_text(json.dumps(dict(sorted(sizes.items())), indent=2) + "\n")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1:])
