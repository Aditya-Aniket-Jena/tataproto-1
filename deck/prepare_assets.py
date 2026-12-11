#!/usr/bin/env python3
"""Extract the official Teliport S4 / Tata Elxsi brand assets from the team's Round-1 proposal PDF.

Usage: python -I deck/prepare_assets.py /path/to/VoltTwin_Full_Submission.pdf
Writes deck/assets/brand/{teliport_s4.png, tata_elxsi.png, s4_title_bg.png}.
If original logo files exist in deck/deck_assets/, build_deck.py prefers those.
"""
import pathlib
import sys

import numpy as np
import pymupdf
from PIL import Image

OUT = pathlib.Path(__file__).resolve().parent / "assets" / "brand"


def white_to_alpha(im: Image.Image) -> Image.Image:
    """GIMP-style colour-to-alpha against white: keeps anti-aliased edges clean on any background."""
    a = np.asarray(im.convert("RGB")).astype(np.float64)
    alpha = (255.0 - a).max(axis=2) / 255.0
    safe = np.where(alpha > 1e-6, alpha, 1.0)[..., None]
    rgb = 255.0 - (255.0 - a) / safe
    out = np.dstack([np.clip(rgb, 0, 255), alpha * 255.0]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def trim(im: Image.Image, pad: int = 6) -> Image.Image:
    box = im.split()[-1].point(lambda v: 255 if v > 10 else 0).getbbox()
    x0, y0, x1, y1 = box
    return im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)))


def main(pdf_path: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open(pdf_path)

    # Title page: background (no logos except Tata Elxsi, baked in) and the Teliport S4 logo with its soft mask.
    page1 = {xref: smask for xref, smask, *_ in doc[0].get_images(full=True)}
    placed = sorted(doc[0].get_image_info(xrefs=True), key=lambda i: -(i["width"] * i["height"]))
    bg_xref = placed[0]["xref"]
    bg = pymupdf.Pixmap(doc, bg_xref)
    bg.save(str(OUT / "s4_title_bg.png"))
    logo_xref = next(x for x, s in page1.items() if s)
    logo = pymupdf.Pixmap(pymupdf.Pixmap(doc, logo_xref), pymupdf.Pixmap(doc, page1[logo_xref]))
    logo.save(str(OUT / "_teliport_raw.png"))
    trim(Image.open(OUT / "_teliport_raw.png").convert("RGBA")).save(OUT / "teliport_s4.png")
    (OUT / "_teliport_raw.png").unlink()

    # Poster page: an 8K raster; the Tata Elxsi lockup sits in the top-right corner on white.
    poster = doc[1].get_images(full=True)[0][0]
    pix = pymupdf.Pixmap(doc, poster)
    pix.save(str(OUT / "_poster.png"))
    page = Image.open(OUT / "_poster.png").convert("RGB")
    W, H = page.size
    # Logo occupies x 94.7-99.4 %, y 1.5-7.4 % of the poster; the navy scope pill ends at 91.3 % and the
    # first card starts at 7.8 %, so this window holds the logo alone.
    corner = page.crop((int(W * 0.940), 0, W, int(H * 0.0765)))
    tata = trim(white_to_alpha(corner), pad=10)
    tata.save(OUT / "tata_elxsi.png")
    (OUT / "_poster.png").unlink()

    for name in ("teliport_s4.png", "tata_elxsi.png", "s4_title_bg.png"):
        im = Image.open(OUT / name)
        print(name, im.size, im.mode)


if __name__ == "__main__":
    main(sys.argv[1])
