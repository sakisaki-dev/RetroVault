#!/usr/bin/env python3
"""Home Screen icon colourways for the Milestones rewards (economy.ts m-icon-gold 16M, m-icon-ice 25M).

Recolours the standard icon set in public/ (scripts/build_app_icons.py) by remapping each pixel's luminance through a
ramp, so every art pixel stays where it is. Writes public/icon-sets/gold/ and public/icon-sets/ice/ (the PNGs, favicon.ico
and a manifest). src/utils/appIcon.ts swaps the page's icon links to them at runtime. Deterministic.

Run: python3 scripts/build_icon_colourways.py
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
OUT = PUBLIC / "icon-sets"
VERSION = "kickoff"


def hexc(h: str) -> tuple[int, int, int]:
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


RAMPS = {
    "gold": [hexc(c) for c in ("1c1200", "5a3a05", "b07d12", "ffc93d", "ffe7a0", "fff8dc")],
    "ice": [hexc(c) for c in ("020307", "0a1118", "1c3a4d", "3a6a85", "8fdcff", "e8fbff")],
}
FILES = ["apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-192.png", "icon-maskable-512.png", "favicon-32.png"]


def recolour(img: Image.Image, ramp: list) -> Image.Image:
    a = np.asarray(img.convert("RGB")).astype(float)
    lum = (0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]) / 255.0
    lum = np.clip((lum - 0.04) / 0.86, 0, 1)
    pos = lum * (len(ramp) - 1)
    i = np.clip(pos.astype(int), 0, len(ramp) - 2)
    f = (pos - i)[..., None]
    r = np.array(ramp, float)
    out = r[i] * (1 - f) + r[i + 1] * f
    return Image.fromarray(np.clip(out + 0.5, 0, 255).astype(np.uint8), "RGB")


def main() -> None:
    for name, ramp in RAMPS.items():
        d = OUT / name
        d.mkdir(parents=True, exist_ok=True)
        made = {f: recolour(Image.open(PUBLIC / f), ramp) for f in FILES}
        for f, im in made.items():
            im.save(d / f, optimize=True)
        fav32 = made["favicon-32.png"]
        made["icon-192.png"].resize((48, 48), Image.NEAREST).save(d / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)], append_images=[fav32.resize((16, 16), Image.NEAREST), fav32])
        manifest = json.loads((PUBLIC / "manifest.webmanifest").read_text())
        manifest["id"] = manifest["start_url"] = manifest["scope"] = "../../"
        manifest["icons"] = [{**ic, "src": ic["src"]} for ic in manifest["icons"]]
        (d / "manifest.webmanifest").write_text(json.dumps(manifest, indent=2) + "\n")
        print(f"icon-sets/{name}: {len(FILES)} PNGs, favicon.ico, manifest")


if __name__ == "__main__":
    main()
