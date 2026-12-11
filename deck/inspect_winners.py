#!/usr/bin/env python3
"""Programmatic inspection of the two winning decks (Canva PDF exports).

Usage:
  python -I inspect_winners.py OUT.json LABEL=deck.pdf[:render_dir] [LABEL=deck.pdf[:render_dir] ...]

render_dir holds pdftoppm PNGs of the same deck (p-01.png ...); it is used for the
whitespace ratio and the raster palette. Prints a readable summary, writes JSON.
"""
import collections
import glob
import json
import os
import re
import sys

import numpy as np
import pymupdf
from PIL import Image

PPT_W_IN = 13.333  # we normalise every size to a 13.333 in x 7.5 in PowerPoint canvas


def hexc(c):
    if c is None:
        return None
    if isinstance(c, int):
        return "#%06X" % c
    r, g, b = [max(0, min(255, round(v * 255))) for v in c[:3]]
    return "#%02X%02X%02X" % (r, g, b)


def family(font):
    font = font.split("+", 1)[-1]
    fam, _, style = font.partition("-")
    return fam, (style or "Regular")


def shape_kind(d):
    kinds = [it[0] for it in d["items"]]
    c = collections.Counter(kinds)
    if kinds == ["re"]:
        return "rect"
    if kinds == ["qu"]:
        return "quad"
    if kinds == ["l"]:
        return "line"
    if set(c) == {"c"} and len(kinds) in (4, 8):
        return "ellipse"
    if set(c) <= {"l", "c"} and c.get("c", 0) == 4 and c.get("l", 0) == 4:
        return "rounded-rect"
    if set(c) == {"l"}:
        return "polygon"
    return "path"


def area(r, page):
    r = pymupdf.Rect(r) & page
    return max(0.0, r.width) * max(0.0, r.height) if not r.is_empty else 0.0


def merge_counts(counter, step=8):
    """Merge near-identical hex colours (rounding each channel) so palettes read cleanly."""
    out = collections.Counter()
    for h, w in counter.items():
        r, g, b = (int(h[i:i + 2], 16) for i in (1, 3, 5))
        r, g, b = (min(255, round(v / step) * step) for v in (r, g, b))
        out["#%02X%02X%02X" % (r, g, b)] += w
    return out


def raster_metrics(png):
    im = Image.open(png).convert("RGB")
    a = np.asarray(im).astype(np.int16)
    q = (a // 16).reshape(-1, 3)
    keys, counts = np.unique(q[:, 0] * 256 + q[:, 1] * 16 + q[:, 2], return_counts=True)
    k = keys[counts.argmax()]
    bg = np.array([k // 256, (k // 16) % 16, k % 16]) * 16 + 8
    quiet = (np.abs(a - bg).max(axis=2) <= 18).mean()
    g = np.asarray(im.convert("L")).astype(np.int16)
    edges = ((np.abs(np.diff(g, axis=0))[:, :-1] > 40) | (np.abs(np.diff(g, axis=1))[:-1, :] > 40)).mean()
    return {"bg": "#%02X%02X%02X" % tuple(int(v) for v in bg), "quiet": round(float(quiet), 3),
            "edge_density": round(float(edges), 4)}


def raster_palette(pngs, n=14):
    tiles = [Image.open(p).convert("RGB").resize((360, 202)) for p in pngs]
    sheet = Image.new("RGB", (360, 202 * len(tiles)))
    for i, t in enumerate(tiles):
        sheet.paste(t, (0, 202 * i))
    pal = sheet.quantize(colors=n, method=Image.Quantize.MEDIANCUT)
    counts = sorted(pal.getcolors(), reverse=True)
    lut = pal.getpalette()
    total = sum(c for c, _ in counts)
    return [("#%02X%02X%02X" % tuple(lut[3 * i:3 * i + 3]), round(100 * c / total, 1)) for c, i in counts]


def inspect(label, pdf, render_dir):
    doc = pymupdf.open(pdf)
    pages, fonts, sizes = [], collections.Counter(), collections.Counter()
    text_cols, fill_cols, stroke_cols = collections.Counter(), collections.Counter(), collections.Counter()
    pngs = sorted(glob.glob(os.path.join(render_dir, "*.png"))) if render_dir else []
    for pno, page in enumerate(doc):
        W, H = page.rect.width, page.rect.height
        scale = PPT_W_IN * 72 / W
        spans = []
        for b in page.get_text("dict")["blocks"]:
            if b.get("type") != 0:
                continue
            for ln in b["lines"]:
                for s in ln["spans"]:
                    t = s["text"].strip()
                    if t:
                        spans.append(s)
        words = sum(len(s["text"].split()) for s in spans)
        page_sizes = collections.Counter()
        for s in spans:
            n = len(s["text"].strip())
            fam, sty = family(s["font"])
            fonts[(fam, sty)] += n
            sz = round(s["size"] * 2) / 2
            sizes[sz] += n
            page_sizes[sz] += n
            text_cols[hexc(s["color"])] += n
        top = [s for s in spans if s["bbox"][1] < 0.22 * H]
        title = max(top, key=lambda s: s["size"], default=None)
        nav = [s["text"].strip() for s in spans if s["bbox"][1] > 0.90 * H]

        drawings = page.get_drawings()
        kinds = collections.Counter()
        bands, bg = [], None
        for d in drawings:
            r = pymupdf.Rect(d["rect"])
            kinds[shape_kind(d)] += 1
            if d.get("fill") is not None:
                a_ = area(r, page.rect)
                if a_ >= 0.95 * W * H:
                    bg = hexc(d["fill"])
                    continue
                fill_cols[hexc(d["fill"])] += a_
                if r.width >= 0.8 * W and 0.03 * H <= r.height <= 0.22 * H:
                    bands.append({"y0": round(r.y0 / H, 3), "y1": round(r.y1 / H, 3), "fill": hexc(d["fill"])})
            if d.get("color") is not None and d.get("width"):
                stroke_cols[hexc(d["color"])] += 1

        imgs = [i for i in page.get_image_info(xrefs=True)]
        mask = np.zeros((int(H // 4) + 1, int(W // 4) + 1), bool)
        full_bleed = 0
        for i in imgs:
            r = pymupdf.Rect(i["bbox"]) & page.rect
            if r.is_empty:
                continue
            if r.width * r.height >= 0.9 * W * H:
                full_bleed += 1
                continue
            mask[int(r.y0 // 4):int(r.y1 // 4) + 1, int(r.x0 // 4):int(r.x1 // 4) + 1] = True

        if spans:
            xs0 = [s["bbox"][0] for s in spans]
            xs1 = [s["bbox"][2] for s in spans]
            ys0 = [s["bbox"][1] for s in spans]
            ys1 = [s["bbox"][3] for s in spans if s["bbox"][1] <= 0.90 * H] or [0]
            margins = {"left_pct": round(100 * min(xs0) / W, 1), "right_pct": round(100 * (W - max(xs1)) / W, 1),
                       "top_pct": round(100 * min(ys0) / H, 1), "bottom_pct": round(100 * (H - max(ys1)) / H, 1)}
        else:
            margins = {}
        rec = {
            "page": pno + 1, "w_pt": W, "h_pt": H,
            "title": title["text"].strip() if title else None,
            "title_size_pt": round(title["size"], 1) if title else None,
            "title_font": family(title["font"]) if title else None,
            "title_color": hexc(title["color"]) if title else None,
            "words": words, "spans": len(spans), "distinct_sizes": len(page_sizes),
            "top_sizes": [(k, v) for k, v in page_sizes.most_common(5)],
            "nav_text": nav[:14],
            "drawings": len(drawings), "shape_kinds": dict(kinds), "title_bands": bands[:3], "bg_rect": bg,
            "images": len(imgs), "full_bleed_images": full_bleed,
            "image_cover_pct": round(100 * mask.mean(), 1),
            "text_margins": margins, "ppt_scale": round(scale, 4),
        }
        if pno < len(pngs):
            rec.update(raster_metrics(pngs[pno]))
        pages.append(rec)

    total_chars = sum(sizes.values())
    scale = PPT_W_IN * 72 / doc[0].rect.width
    summary = {
        "label": label, "pages": len(doc), "page_pt": [doc[0].rect.width, doc[0].rect.height],
        "page_in": [round(doc[0].rect.width / 72, 2), round(doc[0].rect.height / 72, 2)],
        "fonts_char_share": [(f"{f}-{s}", round(100 * n / total_chars, 1)) for (f, s), n in fonts.most_common(12)],
        "sizes_char_share": [(k, round(k * scale, 1), round(100 * v / total_chars, 1))
                             for k, v in sorted(sizes.items(), key=lambda kv: -kv[1])[:14]],
        "text_colors": [(k, round(100 * v / total_chars, 1)) for k, v in merge_counts(text_cols).most_common(10)],
        "fill_colors_by_area": [(k, round(100 * v / sum(fill_cols.values()), 1))
                                for k, v in merge_counts(fill_cols).most_common(14)],
        "stroke_colors": merge_counts(stroke_cols).most_common(8),
        "raster_palette": raster_palette(pngs) if pngs else [],
        "words_per_page_mean": round(sum(p["words"] for p in pages) / len(pages)),
        "quiet_mean": round(sum(p.get("quiet", 0) for p in pages) / len(pages), 3),
    }
    return summary, pages


def show(summary, pages):
    s = summary
    print(f"\n=== {s['label']}: {s['pages']} pages, {s['page_pt'][0]:.0f} x {s['page_pt'][1]:.0f} pt "
          f"({s['page_in'][0]} x {s['page_in'][1]} in)")
    print("fonts (share of characters):", ", ".join(f"{f} {p}%" for f, p in s["fonts_char_share"]))
    print("sizes pt -> PPT-13.33in pt (share):",
          ", ".join(f"{a}->{b} ({c}%)" for a, b, c in s["sizes_char_share"]))
    print("text colours:", ", ".join(f"{c} {p}%" for c, p in s["text_colors"]))
    print("fill colours by area:", ", ".join(f"{c} {p}%" for c, p in s["fill_colors_by_area"]))
    print("stroke colours:", ", ".join(f"{c} x{n}" for c, n in s["stroke_colors"]))
    print("raster palette:", ", ".join(f"{c} {p}%" for c, p in s["raster_palette"]))
    print(f"mean words/page {s['words_per_page_mean']}, mean quiet (background-coloured) pixels "
          f"{100 * s['quiet_mean']:.0f}%")
    print("pg | title (size, font, colour) | words | sizes | imgs cover% | shapes | quiet% edge | margins L/R/T/B %")
    for p in pages:
        sk = " ".join(f"{k}:{v}" for k, v in sorted(p["shape_kinds"].items(), key=lambda kv: -kv[1])[:5])
        m = p["text_margins"]
        mm = f"{m.get('left_pct')}/{m.get('right_pct')}/{m.get('top_pct')}/{m.get('bottom_pct')}" if m else "-"
        tf = p["title_font"]
        print(f"{p['page']:>2} | {str(p['title'])[:48]!r} ({p['title_size_pt']}, {tf[0] + '-' + tf[1] if tf else '-'},"
              f" {p['title_color']}) | {p['words']} | {p['distinct_sizes']} | {p['images']} {p['image_cover_pct']}%"
              f" | {p['drawings']} [{sk}] | {100 * p.get('quiet', 0):.0f}% {p.get('edge_density')} | {mm}"
              f" | bands {p['title_bands'][:1]} bg {p['bg_rect'] or p.get('bg')}")
        if p["nav_text"]:
            print("     bottom text:", " | ".join(p["nav_text"])[:160])


def main():
    out, specs = sys.argv[1], sys.argv[2:]
    result = {}
    for spec in specs:
        label, _, rest = spec.partition("=")
        pdf, _, rdir = rest.partition(":")
        summary, pages = inspect(label, pdf, rdir or None)
        show(summary, pages)
        result[label] = {"summary": summary, "pages": pages}
    with open(out, "w") as fh:
        json.dump(result, fh, indent=1, default=str)
    print("\nwrote", out)


if __name__ == "__main__":
    main()
