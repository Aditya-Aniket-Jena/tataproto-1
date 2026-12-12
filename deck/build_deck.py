#!/usr/bin/env python3
"""Build deck/final_pitch_deck.pptx: the VoltTwin Studio pitch deck (Teliport Season 4, Case Study 2).

Visual language follows the Season 3 winning deck the team supplied: a sky-blue title band with the Tata Elxsi logo,
dark-blue section pills with a light offset shadow, light-blue panels, traffic-light tables, chevron flows, a peach
takeaway strip and a bottom section bar that marks where the talk is.

Everything a judge reads is native and editable: text, tables, charts (PowerPoint chart parts), diagrams built from
shapes and connectors, and a 117-circle heat map drawn from the app's own sample data. Pictures are limited to app
screenshots, the official Season 4 logos/background and Lucide line icons (deck/assets/icons, see make_icons.cjs).

Run:   python -I deck/build_deck.py
Needs: python-pptx, Pillow, fontTools. Poppins and Inter must be installed for the text-fit check (the deck itself
only references the font names). Every number on the slides is traced in deck/deck_blueprint.md. Placeholders the
team still has to fill are tagged TO CONFIRM / LINK_TO_ADD so they are easy to find.
"""
from __future__ import annotations

import json
import math
import pathlib
import re

from fontTools.ttLib import TTFont
from lxml import etree
from PIL import Image, ImageFont
from pptx import Presentation
from pptx.chart.data import CategoryChartData, XyChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION, XL_LEGEND_POSITION, XL_MARKER_STYLE
from pptx.enum.chart import XL_TICK_LABEL_POSITION, XL_TICK_MARK
from pptx.enum.dml import MSO_LINE_DASH_STYLE
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.opc.constants import RELATIONSHIP_TYPE as RT
from pptx.oxml.ns import qn
from pptx.util import Emu, Pt

DECK = pathlib.Path(__file__).resolve().parent
REPO = DECK.parent
BRAND = DECK / "assets" / "brand"
SHOTS = DECK / "assets" / "screens"
ICONS = DECK / "assets" / "icons"
ORIGINAL_LOGOS = DECK / "deck_assets"  # optional: the team's original logo files take priority
SAMPLE = REPO / "apps" / "web" / "src" / "home" / "studio-sample.json"
OUT = DECK / "final_pitch_deck.pptx"
FONT_DIR = pathlib.Path.home() / "Library" / "Fonts"

# ---------------------------------------------------------------- design tokens (Winner 2 palette)
SKY, BLUE, BLUE_D, PILL_SH = "3BADF6", "1565C0", "0D4FA8", "8DCCF8"
NAVY, MUTED, WHITE = "0A2A66", "4D6283", "FFFFFF"
PANEL, PANEL2, GRID, NAV = "EAF5FD", "D6ECFC", "A6D3F5", "0C57BB"
ORANGE, RED, GREEN, YELLOW = "F7A21B", "E5352B", "5DB54A", "F5C842"
PEACH, PEACH_LINE = "FDE7DF", "F6C3B1"
PASS, FAIL, WARN = "2E8B3E", "D2342A", "B7791F"
BOX_IN, BOX_IN_LINE = "FDEBDC", "E5A779"      # Winner diagram: input boxes
BOX_GR, BOX_GR_LINE = "DCEDD3", "6AA84F"      # Winner diagram: process boxes
BOX_OR, BOX_OR_LINE = "FFC93C", "D99A00"      # Winner diagram: decision boxes
S_BASE, S_A, S_B = "087F73", "6483C1", "D68B46"  # the app's design colours (DecisionCharts.tsx)
TAG_FG, TAG_BG = "8A5300", "FFF0D2"
T_BLUE, T_GREEN, T_AMBER, T_RED = "2F6FD0", "49A27A", "E9B44C", "D9533B"  # heat-map ramp, as in the app

SW, SH = 13.333, 7.5
LM, RM = 0.2, 13.133
CW = RM - LM
BAND_W, BAND_H = 12.22, 0.62
TOP, BOT = 0.8, 7.03
NAV_Y = 7.15
TAKE_Y, TAKE_H = 6.64, 0.39

TABS = ["PROBLEM IDENTIFICATION", "PROPOSED SOLUTION", "ENGINEERING", "RESULTS & VALIDATION", "EDGE & FEASIBILITY",
        "IMPACT & ROADMAP"]

BODY = dict(font="Poppins Medium", size=10, color=NAVY)
BOLD = dict(font="Poppins", bold=True)

ALIGN = {"l": PP_ALIGN.LEFT, "c": PP_ALIGN.CENTER, "r": PP_ALIGN.RIGHT, "j": PP_ALIGN.JUSTIFY}
ANCHOR = {"t": MSO_ANCHOR.TOP, "m": MSO_ANCHOR.MIDDLE, "b": MSO_ANCHOR.BOTTOM}


def In(v: float) -> Emu:
    return Emu(int(round(v * 914400)))


def rgb(h: str) -> RGBColor:
    return RGBColor.from_string(h)


# ---------------------------------------------------------------- font metrics for the fit check
FONT_FILES = {
    ("Inter", False, False): "Inter-Regular.ttf",
    ("Inter", True, False): "Inter-Bold.ttf",
    ("Inter", False, True): "Inter-Italic.ttf",
    ("Inter Medium", False, False): "Inter-Medium.ttf",
    ("Inter SemiBold", False, False): "Inter-SemiBold.ttf",
    ("Inter SemiBold", False, True): "Inter-SemiBoldItalic.ttf",
    ("Poppins", False, False): "Poppins-Regular.ttf",
    ("Poppins", True, False): "Poppins-Bold.ttf",
    ("Poppins Medium", False, False): "Poppins-Medium.ttf",
    ("Poppins SemiBold", False, False): "Poppins-SemiBold.ttf",
}
FALLBACK = {"Poppins": "Inter", "Poppins Medium": "Inter Medium", "Poppins SemiBold": "Inter SemiBold"}


class Fonts:
    def __init__(self) -> None:
        self.ok = all((FONT_DIR / f).exists() for f in set(FONT_FILES.values()))
        self._pil: dict[str, ImageFont.FreeTypeFont] = {}
        self._cmap: dict[str, set[int]] = {}
        self._lh: dict[str, float] = {}

    def file(self, st: dict) -> str:
        key = (st["font"], bool(st.get("bold")), bool(st.get("italic")))
        return FONT_FILES.get(key) or FONT_FILES.get((key[0], key[1], False)) or FONT_FILES[(key[0], False, False)]

    def _load(self, f: str) -> None:
        if f not in self._pil:
            self._pil[f] = ImageFont.truetype(str(FONT_DIR / f), 200)
            tt = TTFont(str(FONT_DIR / f))
            self._cmap[f] = set(tt.getBestCmap())
            hh = tt["hhea"]
            self._lh[f] = (hh.ascent - hh.descent + hh.lineGap) / tt["head"].unitsPerEm

    def has(self, c: str, st: dict) -> bool:
        if not self.ok or c.isspace():
            return True
        f = self.file(st)
        self._load(f)
        return ord(c) in self._cmap[f]

    def segments(self, text: str, st: dict) -> list[tuple[str, dict]]:
        """Split a run so that only glyphs missing from Poppins fall back to the matching Inter weight."""
        if not st["font"].startswith("Poppins"):
            return [(text, st)]
        alt = {**st, "font": FALLBACK.get(st["font"], "Inter")}
        out: list[tuple[str, dict]] = []
        for c in text:
            sty = st if self.has(c, st) else alt
            if out and out[-1][1] is sty:
                out[-1] = (out[-1][0] + c, sty)
            else:
                out.append((c, sty))
        return out

    def width(self, text: str, st: dict) -> float:
        """Advance width in points."""
        if not self.ok:
            return len(text) * st["size"] * 0.58
        total = 0.0
        for seg, sty in self.segments(text, st):
            f = self.file(sty)
            self._load(f)
            size = sty["size"] * (0.66 if sty.get("baseline") else 1.0)
            total += self._pil[f].getlength(seg) * size / 200 + sty.get("spc", 0) * len(seg)
        return total

    def line_factor(self, st: dict) -> float:
        if not self.ok:
            return 1.21
        f = self.file(st)
        self._load(f)
        return self._lh[f]


FONTS = Fonts()
WARNINGS: list[str] = []


def smart(t: str) -> str:
    t = re.sub(r'(^|[\s(\[{/])"', "\\1\u201c", t)
    t = t.replace('"', "\u201d").replace("'", "\u2019")
    return t


# ---------------------------------------------------------------- paragraphs and runs
def R(text: str, **st) -> tuple:
    return (text, st)


def B(text: str, **st) -> tuple:
    """Bold emphasis run (Poppins Bold), the way the reference deck highlights key phrases."""
    return (text, {**BOLD, **st})


def P(*runs, align="l", before=0.0, after=0.0, line=None, bullet=None, indent=0.15, bcolor=None) -> dict:
    rr = [r if isinstance(r, tuple) else (r, {}) for r in runs]
    return dict(runs=rr, align=align, before=before, after=after, line=line, bullet=bullet, indent=indent,
                bcolor=bcolor)


def bl(*runs, after=2.0, bullet="•", bcolor=None, **kw) -> dict:
    """Bullet paragraph: round navy dots by default, orange triangles with bullet='▶'."""
    col = bcolor or (ORANGE if bullet == "▶" else NAVY)
    return P(*runs, bullet=bullet, bcolor=col, after=after, **kw)


def eq(text: str, **st) -> list:
    """'C_i dT_i/dt = I_i^2R_i' -> runs with sub/superscripts. _x or _{xy}; ^x or ^{xy}."""
    out, buf, i = [], "", 0
    while i < len(text):
        c = text[i]
        if c in "_^" and i + 1 < len(text):
            if buf:
                out.append(R(buf, **st))
                buf = ""
            if text[i + 1] == "{":
                j = text.index("}", i)
                tok, i = text[i + 2:j], j + 1
            else:
                tok, i = text[i + 1], i + 2
            out.append(R(tok, **st, baseline=-25000 if c == "_" else 30000))
            continue
        buf += c
        i += 1
    if buf:
        out.append(R(buf, **st))
    return out


def add_run(p, text: str, st: dict) -> None:
    t = text if st.get("raw") else smart(text)
    for seg, sty in FONTS.segments(t, st):
        r = p.add_run()
        r.text = seg
        f = r.font
        f.name = sty["font"]
        f.size = Pt(sty["size"])
        f.bold = bool(sty.get("bold"))
        f.italic = bool(sty.get("italic"))
        f.color.rgb = rgb(sty.get("color", NAVY))
        rpr = r._r.get_or_add_rPr()
        rpr.set("lang", "en-GB")
        if sty.get("spc"):
            rpr.set("spc", str(int(sty["spc"] * 100)))
        if sty.get("baseline"):
            rpr.set("baseline", str(sty["baseline"]))


def _pitch(styles: list[dict], para: dict) -> float:
    size = max(s["size"] for s in styles)
    if isinstance(para["line"], (int, float)) and para["line"] > 3:
        return float(para["line"])
    if para["line"] is None and styles[0]["font"].startswith("Poppins"):
        return round(size * 1.18, 1)
    mult = para["line"] if isinstance(para["line"], float) else 1.0
    return size * FONTS.line_factor(styles[0]) * mult


def fill_paragraphs(tf, paras: list, base: dict) -> None:
    for i, para in enumerate(paras):
        para = para if isinstance(para, dict) else P(para)
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = ALIGN[para["align"]]
        styles = [{**base, **st} for _, st in para["runs"]] or [base]
        if para["before"]:
            p.space_before = Pt(para["before"])
        if para["after"]:
            p.space_after = Pt(para["after"])
        if isinstance(para["line"], float) and para["line"] <= 3:
            p.line_spacing = para["line"]
        else:
            p.line_spacing = Pt(_pitch(styles, para)) if (para["line"] or styles[0]["font"].startswith("Poppins")) else None
        for (text, _), st in zip(para["runs"], styles):
            add_run(p, text, st)
        if para["bullet"]:
            ppr = p._p.get_or_add_pPr()
            ind = int(para["indent"] * 914400)
            ppr.set("marL", str(ind))
            ppr.set("indent", str(-ind))
            clr = etree.SubElement(ppr, qn("a:buClr"))
            etree.SubElement(clr, qn("a:srgbClr"), val=para.get("bcolor") or NAVY)
            etree.SubElement(ppr, qn("a:buSzPct"), val="80000" if para["bullet"] == "▶" else "100000")
            etree.SubElement(ppr, qn("a:buFont"), typeface="Inter")
            etree.SubElement(ppr, qn("a:buChar"), char=para["bullet"])
        endp = p._p.find(qn("a:endParaRPr"))
        if endp is None:
            endp = etree.SubElement(p._p, qn("a:endParaRPr"))
        endp.set("lang", "en-GB")
        endp.set("sz", str(int(styles[-1]["size"] * 100)))


def wrap_lines(runs: list, width_pt: float) -> tuple[int, float]:
    lines, cur, space, longest = 1, 0.0, 0.0, 0.0
    for text, st in runs:
        for tok in re.findall(r"\s+|\S+", smart(text) if not st.get("raw") else text):
            w = FONTS.width(tok, st)
            if tok.isspace():
                space += w
                continue
            if cur > 0 and cur + space + w > width_pt:
                lines += 1
                cur = w
            else:
                cur += space + w
            space = 0.0
            longest = max(longest, w)
    return lines, longest


def text_height(paras: list, base: dict, width_in: float) -> tuple[float, float]:
    total, longest = 0.0, 0.0
    for k, para in enumerate(paras):
        para = para if isinstance(para, dict) else P(para)
        runs = [(t, {**base, **st}) for t, st in para["runs"]] or [("", base)]
        w = width_in - (para["indent"] if para["bullet"] else 0)
        n, lw = wrap_lines(runs, w * 72)
        longest = max(longest, lw / 72 - w)
        total += para["before"] + n * _pitch([s for _, s in runs], para)
        if k < len(paras) - 1:
            total += para["after"]
    return total / 72, longest


class Ctx:
    slide_no = 0


def check(name: str, paras: list, base: dict, w: float, h: float, limit: float = 0.92) -> None:
    need, over = text_height(paras, base, w)
    if over > 0.005:
        WARNINGS.append(f"slide {Ctx.slide_no:02d} [{name}] a word is {over:.2f} in wider than the box")
    if h > 0 and need > h * limit:
        WARNINGS.append(f"slide {Ctx.slide_no:02d} [{name}] text needs {need:.2f} in of {h:.2f} in ({need / h:.0%})")


# ---------------------------------------------------------------- shapes
def _strip_style(shp) -> None:
    st = shp._element.find(qn("p:style"))
    if st is not None:
        shp._element.remove(st)


def shadow(shp, blur=6.0, dist=1.5, alpha=18, color=NAVY) -> None:
    sppr = shp._element.spPr
    eff = sppr.find(qn("a:effectLst"))
    if eff is None:
        eff = etree.SubElement(sppr, qn("a:effectLst"))
    sh = etree.SubElement(eff, qn("a:outerShdw"), blurRad=str(int(blur * 12700)), dist=str(int(dist * 12700)),
                          dir="2700000", algn="tl", rotWithShape="0")
    c = etree.SubElement(sh, qn("a:srgbClr"), val=color)
    etree.SubElement(c, qn("a:alpha"), val=str(alpha * 1000))


def _guard(kind: str, name, x, y, w, h) -> None:
    """A zero or negative extent makes PowerPoint offer to 'repair' the file, so fail the build instead."""
    if w <= 0 or h <= 0:
        raise ValueError(f"slide {Ctx.slide_no}: {kind} {name!r} has size {w:.3f} x {h:.3f} in")
    if x < -0.01 or y < -0.01 or x + w > SW + 0.01 or y + h > SH + 0.01:
        raise ValueError(f"slide {Ctx.slide_no}: {kind} {name!r} leaves the slide ({x:.2f}, {y:.2f}, {w:.2f}, {h:.2f})")


def box(s, x, y, w, h, fill=None, line=None, line_w=0.75, radius=None, shape=None, shade=False, name=None, dash=False,
        rot=0):
    _guard("shape", name, x, y, w, h)
    kind = shape or (MSO_SHAPE.ROUNDED_RECTANGLE if radius else MSO_SHAPE.RECTANGLE)
    shp = s.shapes.add_shape(kind, In(x), In(y), In(w), In(h))
    _strip_style(shp)
    if radius and kind == MSO_SHAPE.ROUNDED_RECTANGLE:
        shp.adjustments[0] = min(0.5, radius / min(w, h))
    if fill:
        shp.fill.solid()
        shp.fill.fore_color.rgb = rgb(fill)
    else:
        shp.fill.background()
    if line:
        shp.line.color.rgb = rgb(line)
        shp.line.width = Pt(line_w)
        if dash:
            shp.line.dash_style = MSO_LINE_DASH_STYLE.DASH
    else:
        shp.line.fill.background()
    if shade:
        shadow(shp)
    if rot:
        shp.rotation = rot
    if name:
        shp.name = name
    return shp


def text(s, x, y, w, h, paras, base=None, *, name=None, inset=(0, 0, 0, 0), anchor="t", fill=None, line=None,
         line_w=0.75, radius=None, shape=None, shade=False, chk=True, wrap=True, limit=0.92, dash=False):
    base = {**BODY, **(base or {})}
    paras = [p if isinstance(p, dict) else P(p) for p in paras]
    _guard("text", name or paras[0]["runs"][0][0][:30], x, y, w, h)
    if fill or line or shape or radius:
        shp = box(s, x, y, w, h, fill=fill, line=line, line_w=line_w, radius=radius, shape=shape, shade=shade,
                  dash=dash)
    else:
        shp = s.shapes.add_textbox(In(x), In(y), In(w), In(h))
    tf = shp.text_frame
    tf.word_wrap = wrap
    tf.auto_size = MSO_AUTO_SIZE.NONE
    tf.margin_left, tf.margin_top, tf.margin_right, tf.margin_bottom = (In(v) for v in inset)
    tf.vertical_anchor = ANCHOR[anchor]
    fill_paragraphs(tf, paras, base)
    label = name or "".join(t for p in paras for t, _ in p["runs"])[:38]
    shp.name = name or f"Text {label}"
    if chk:
        check(label, paras, base, w - inset[0] - inset[2], h - inset[1] - inset[3], limit)
    return shp


def connector(s, x1, y1, x2, y2, color=NAVY, width=1.0, head=False, tail=True, dash=False, name=None):
    from pptx.enum.shapes import MSO_CONNECTOR
    c = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, In(x1), In(y1), In(x2), In(y2))
    _strip_style(c)
    c.line.color.rgb = rgb(color)
    c.line.width = Pt(width)
    ln = c.line._get_or_add_ln()
    if dash:
        etree.SubElement(ln, qn("a:prstDash"), val="dash")
    if head:
        etree.SubElement(ln, qn("a:headEnd"), type="triangle", w="med", len="med")
    if tail:
        etree.SubElement(ln, qn("a:tailEnd"), type="triangle", w="med", len="med")
    if name:
        c.name = name
    return c


def elbow(s, a, a_site, b, b_site, color=NAVY, width=1.0, name="Elbow arrow"):
    from pptx.enum.shapes import MSO_CONNECTOR
    c = s.shapes.add_connector(MSO_CONNECTOR.ELBOW, 0, 0, In(1), In(1))
    _strip_style(c)
    c.line.color.rgb = rgb(color)
    c.line.width = Pt(width)
    etree.SubElement(c.line._get_or_add_ln(), qn("a:tailEnd"), type="triangle", w="med", len="med")
    c.begin_connect(a, a_site)
    c.end_connect(b, b_site)
    c.name = name
    return c


def link(s, a, a_site, b, b_site, color=NAVY, width=1.0, tail=True, dash=False, name="Arrow"):
    c = connector(s, 0, 0, 1, 1, color=color, width=width, tail=tail, dash=dash, name=name)
    c.begin_connect(a, a_site)
    c.end_connect(b, b_site)
    return c


def picture(s, path, x, y, w, h=None, crop=(0, 0, 0, 0), name=None, alt=None):
    iw, ih = Image.open(path).size
    l, t, r, b = crop
    if h is None:
        h = w * (ih * (1 - t - b)) / (iw * (1 - l - r))
    _guard("picture", name, x, y, w, h)
    pic = s.shapes.add_picture(str(path), In(x), In(y), In(w), In(h))
    pic.crop_left, pic.crop_top, pic.crop_right, pic.crop_bottom = l, t, r, b
    if name:
        pic.name = name
    if alt:
        pic._element.nvPicPr.cNvPr.set("descr", alt)
    return pic


class Frame:
    """A native browser window around a screenshot; maps capture CSS px to slide inches for badges."""

    BAR, INSET = 0.3, 0.04

    def __init__(self, s, path, x, y, w, crop=(0, 0, 0, 0), url="localhost:8770", scale=2.0, name="", alt=""):
        self.iw, self.ih = Image.open(path).size
        l, t, r, b = crop
        self.crop, self.scale = crop, scale
        self.cw, self.ch = self.iw * (1 - l - r), self.ih * (1 - t - b)
        self.pw = w - 2 * self.INSET
        self.ph = self.pw * self.ch / self.cw
        self.x, self.y, self.w = x, y, w
        self.h = self.BAR + self.ph + self.INSET
        box(s, x, y, w, self.h, fill="DCEBF8", line=GRID, radius=0.07, shade=True, name=f"Browser frame {name}")
        for i, col in enumerate(("F26B5B", "F5C14B", "5DC26A")):
            box(s, x + 0.12 + i * 0.13, y + self.BAR / 2 - 0.04, 0.08, 0.08, fill=col, shape=MSO_SHAPE.OVAL,
                name=f"Window dot {i + 1}")
        pill_w = min(2.5, w - 0.7)
        text(s, x + 0.55, y + 0.055, pill_w, 0.19, [P(R(url, font="Inter", size=9, color=MUTED))], fill=WHITE,
             radius=0.09, inset=(0.09, 0, 0.05, 0), anchor="m", name=f"Address bar {name}", chk=False)
        self.px, self.py = x + self.INSET, y + self.BAR
        picture(s, path, self.px, self.py, self.pw, self.ph, crop=crop, name=f"Screenshot {name}", alt=alt)

    def at(self, cx: float, cy: float) -> tuple[float, float]:
        l, t, _, _ = self.crop
        X = (cx * self.scale - l * self.iw) / self.cw
        Y = (cy * self.scale - t * self.ih) / self.ch
        return self.px + X * self.pw, self.py + Y * self.ph


def frame_height(path, w, crop=(0, 0, 0, 0)) -> float:
    iw, ih = Image.open(path).size
    l, t, r, b = crop
    return Frame.BAR + (w - 2 * Frame.INSET) * ih * (1 - t - b) / (iw * (1 - l - r)) + Frame.INSET


# ---------------------------------------------------------------- Winner 2 components
def badge(s, cx, cy, n, d=0.27, fill=BLUE):
    shp = text(s, cx - d / 2, cy - d / 2, d, d, [P(B(str(n), size=10.5 if d >= 0.26 else 9.5, color=WHITE), align="c")],
               fill=fill, line=WHITE, line_w=1.5, shape=MSO_SHAPE.OVAL, anchor="m", name=f"Number badge {n}", chk=False)
    shadow(shp, blur=4, dist=1, alpha=25)
    return shp


def pill(s, x, y, w, label, h=0.34, size=11.5, align="c", fill=BLUE, off=0.045):
    """Dark-blue section header with the light-blue offset shadow used throughout the reference deck."""
    box(s, x + off, y + off, w, h, fill=PILL_SH, radius=0.05, name=f"Pill shadow {label[:24]}")
    return text(s, x, y, w, h, [P(B(label.upper(), size=size, color=WHITE), align=align)], fill=fill, radius=0.05,
                anchor="m", inset=(0.1, 0, 0.1, 0), name=f"Pill {label[:30]}", limit=1.0)


def subpill(s, x, y, label, size=9, h=0.22, fill=BLUE, w=None):
    st = dict(**BOLD, size=size, color=WHITE)
    w = w or FONTS.width(label, st) / 72 + 0.22
    text(s, x, y, w, h, [P(B(label, size=size, color=WHITE), align="c")], fill=fill, anchor="m",
         name=f"Sub-pill {label}", chk=False)
    return w


def panel(s, x, y, w, h, fill=PANEL, line=None, radius=0.06, name="Panel", shade=False):
    return box(s, x, y, w, h, fill=fill, line=line, radius=radius, name=name, shade=shade)


def takeaway(s, runs, y=TAKE_Y, h=TAKE_H, x=LM, w=CW, size=11):
    paras = [P(*[(t, {**BOLD, "size": size, "color": NAVY, **st}) for t, st in runs], align="c")]
    return text(s, x, y, w, h, paras, fill=PEACH, line=PEACH_LINE, radius=0.05, anchor="m", inset=(0.15, 0, 0.15, 0),
                name="Takeaway strip")


def tag(s, x, y, label, name=None, size=8.5):
    st = dict(font="Poppins", bold=True, size=size, color=TAG_FG, spc=0.4)
    w = FONTS.width(label, st) / 72 + 0.22
    text(s, x, y, w, 0.22, [P(R(label, **st), align="c")], fill=TAG_BG, line="E9C77E", radius=0.11, anchor="m",
         name=name or f"Tag {label}", chk=False)
    return w


def gradient(shp, stops: list[tuple[float, str]], angle=0) -> None:
    sppr = shp._element.spPr
    for tagname in ("a:solidFill", "a:noFill", "a:gradFill"):
        el = sppr.find(qn(tagname))
        if el is not None:
            sppr.remove(el)
    gf = etree.Element(qn("a:gradFill"), rotWithShape="1")
    gs = etree.SubElement(gf, qn("a:gsLst"))
    for pos, col in stops:
        g = etree.SubElement(gs, qn("a:gs"), pos=str(int(pos * 100000)))
        etree.SubElement(g, qn("a:srgbClr"), val=col)
    etree.SubElement(gf, qn("a:lin"), ang=str(int(angle * 60000)), scaled="0")
    geom = sppr.find(qn("a:prstGeom"))
    geom.addnext(gf)


def tri_right(s, cx, cy, vw=0.17, vh=0.22, fill=BLUE, grad=False, name="Triangle arrow"):
    """Right-pointing triangle with visual width vw and height vh (the shape is rotated 90 degrees)."""
    shp = box(s, cx - vh / 2, cy - vw / 2, vh, vw, fill=fill, shape=MSO_SHAPE.ISOSCELES_TRIANGLE, rot=90, name=name)
    if grad:
        gradient(shp, [(0, "FBC02D"), (1, "E8412C")], angle=90)
    return shp


def tri_down(s, cx, y, w=0.46, h=0.17, fill=SKY, name="Down chevron"):
    return box(s, cx - w / 2, y, w, h, fill=fill, shape=MSO_SHAPE.ISOSCELES_TRIANGLE, rot=180, name=name)


def chevrons(s, x, cy, n=3, w=0.13, h=0.26, gap=0.06, fill=BLUE):
    for i in range(n):
        box(s, x + i * (w + gap), cy - h / 2, w, h, fill=fill, shape=MSO_SHAPE.CHEVRON, name="Flow chevron")
    return n * w + (n - 1) * gap


def divider(s, x, y1, y2, color="5AA9EE", width=1.25):
    return connector(s, x, y1, x, y2, color=color, width=width, tail=False, name="Column divider")


def icon(s, name, x, y, size, color="navy"):
    return picture(s, ICONS / f"{name}-{color}.png", x, y, size, size, name=f"Icon {name}", alt=f"{name} icon")


def icon_circle(s, name, cx, cy, d=0.5, fill=BLUE):
    c = box(s, cx - d / 2, cy - d / 2, d, d, fill=fill, shape=MSO_SHAPE.OVAL, name=f"Icon circle {name}")
    k = d * 0.56
    icon(s, name, cx - k / 2, cy - k / 2, k, "white")
    return c


def dot(s, cx, cy, color, d=0.17, name="Status dot"):
    shp = box(s, cx - d / 2, cy - d / 2, d, d, fill=color, shape=MSO_SHAPE.OVAL, name=name)
    shadow(shp, blur=2, dist=0.8, alpha=22)
    return shp


def check_icon(s, x, y, ok=True, d=0.22):
    return text(s, x, y, d, d, [P(R("✓" if ok else "✕", font="Inter", bold=True, size=9.5, color=WHITE), align="c")],
                fill=PASS if ok else FAIL, shape=MSO_SHAPE.OVAL, anchor="m", name="Check icon", chk=False)


def ramp(t: float) -> str:
    stops = [(0.0, T_BLUE), (0.34, T_GREEN), (0.68, T_AMBER), (1.0, T_RED)]
    t = max(0.0, min(1.0, t))
    for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
        if t <= p1:
            k = (t - p0) / (p1 - p0)
            a = [int(c0[i:i + 2], 16) for i in (0, 2, 4)]
            b = [int(c1[i:i + 2], 16) for i in (0, 2, 4)]
            return "".join(f"{round(a[j] + (b[j] - a[j]) * k):02X}" for j in range(3))
    return stops[-1][1]


# ---------------------------------------------------------------- tables
_TCPR_ORDER = ["lnL", "lnR", "lnT", "lnB", "lnTlToBr", "lnBlToTr", "cell3D", "noFill", "solidFill", "gradFill",
               "blipFill", "pattFill", "grpFill", "headers", "extLst"]


def cell_border(cell, side: str, color=GRID, width=0.75) -> None:
    tcpr = cell._tc.get_or_add_tcPr()
    tagname = f"ln{side}"
    old = tcpr.find(qn(f"a:{tagname}"))
    if old is not None:
        tcpr.remove(old)
    ln = etree.Element(qn(f"a:{tagname}"), w=str(int(width * 12700)), cap="flat", cmpd="sng", algn="ctr")
    if color:
        sf = etree.SubElement(ln, qn("a:solidFill"))
        etree.SubElement(sf, qn("a:srgbClr"), val=color)
    else:
        etree.SubElement(ln, qn("a:noFill"))
    etree.SubElement(ln, qn("a:prstDash"), val="solid")
    rank = _TCPR_ORDER.index(tagname)
    for i, child in enumerate(tcpr):
        name = etree.QName(child).localname
        if name in _TCPR_ORDER and _TCPR_ORDER.index(name) > rank:
            tcpr.insert(i, ln)
            return
    tcpr.append(ln)


def table(s, x, y, widths, heights, rows, *, header=True, size=9.5, head_fill=BLUE, head_color=WHITE, first_col=False,
          fills=None, styles=None, align=None, valign="m", name="Table", margins=(0.06, 0.03, 0.06, 0.03),
          plan_bottom=None, head_size=None):
    """Reference-deck table: blue header, light-blue grid, optional light-blue first column.
    rows: list of lists; each cell a string or a list of runs (R tuples) or paragraphs (dicts).
    Returns column x-edges and row y-edges (planned) so overlays such as status dots can be placed."""
    _guard("table", name, x, y, sum(widths), sum(heights))
    shp = s.shapes.add_table(len(rows), len(widths), In(x), In(y), In(sum(widths)), In(sum(heights)))
    shp.name = name
    tbl = shp.table
    sid = tbl._tbl.tblPr.find(qn("a:tableStyleId"))
    if sid is None:
        sid = etree.SubElement(tbl._tbl.tblPr, qn("a:tableStyleId"))
    sid.text = "{2D5ABB26-0587-4C30-8999-92F81FD0307C}"  # No Style, No Grid: every format below is explicit
    for k in ("firstRow", "bandRow"):
        tbl._tbl.tblPr.set(k, "0")
    for i, wv in enumerate(widths):
        tbl.columns[i].width = In(wv)
    for j, hv in enumerate(heights):
        tbl.rows[j].height = In(hv)
    total_h = 0.0
    for j, row in enumerate(rows):
        need_row = heights[j]
        for i, val in enumerate(row):
            cell = tbl.cell(j, i)
            cell.margin_left, cell.margin_top, cell.margin_right, cell.margin_bottom = (In(v) for v in margins)
            cell.vertical_anchor = ANCHOR[valign]
            is_head = header and j == 0
            base = {**BODY, "size": size}
            if is_head:
                base.update(**BOLD, color=head_color, size=head_size or size)
            elif first_col and i == 0:
                base.update(**BOLD)
            if styles and styles.get((j, i)):
                base.update(styles[(j, i)])
            if isinstance(val, str):
                paras = [P(R(val))]
            elif val and isinstance(val[0], dict):
                paras = val
            else:
                paras = [P(*val)] if val else [P(R(""))]
            al = "c" if is_head and not align else (align[i] if align else "l")
            for p in paras:
                p["align"] = p.get("align") if p.get("align") != "l" else al
            tf = cell.text_frame
            tf.word_wrap = True
            fill_paragraphs(tf, paras, base)
            fill = None
            if is_head:
                fill = head_fill
            elif fills and fills.get((j, i)):
                fill = fills[(j, i)]
            elif fills and fills.get(j):
                fill = fills[j]
            elif first_col and i == 0:
                fill = PANEL
            if fill:
                cell.fill.solid()
                cell.fill.fore_color.rgb = rgb(fill)
            else:
                cell.fill.background()
            for side in ("L", "R", "T", "B"):
                cell_border(cell, side, GRID, 0.75)
            need, _ = text_height(paras, base, widths[i] - margins[0] - margins[2])
            need_row = max(need_row, need + margins[1] + margins[3] + 0.02)
        if need_row > heights[j] + 0.01:
            WARNINGS.append(f"slide {Ctx.slide_no:02d} [{name}] row {j} grows {heights[j]:.2f}->{need_row:.2f} in")
        total_h += need_row
    if plan_bottom and y + total_h > plan_bottom + 0.01:
        WARNINGS.append(f"slide {Ctx.slide_no:02d} [{name}] table ends at {y + total_h:.2f} in, planned {plan_bottom:.2f}")
    xs = [x]
    for wv in widths:
        xs.append(xs[-1] + wv)
    ys = [y]
    for hv in heights:
        ys.append(ys[-1] + hv)
    return xs, ys


# ---------------------------------------------------------------- charts
def chart_frame(chart, legend=False, size=9.5) -> None:
    chart.font.name = "Poppins Medium"
    chart.font.size = Pt(size)
    chart.font.color.rgb = rgb(NAVY)
    chart.has_title = False
    chart.has_legend = legend
    if legend:
        chart.legend.position = XL_LEGEND_POSITION.BOTTOM
        chart.legend.include_in_layout = False
        chart.legend.font.size = Pt(size)
        chart.legend.font.color.rgb = rgb(NAVY)
    cs = chart._chartSpace
    sppr = cs.find(qn("c:spPr"))
    if sppr is None:
        sppr = etree.Element(qn("c:spPr"))
        cs.find(qn("c:chart")).addnext(sppr)
    for child in list(sppr):
        sppr.remove(child)
    etree.SubElement(sppr, qn("a:noFill"))
    ln = etree.SubElement(sppr, qn("a:ln"))
    etree.SubElement(ln, qn("a:noFill"))


def quiet_axes(chart, value_visible=False, cat_size=9.5, grid=True, vmin=None, vmax=None, unit=None) -> None:
    va, ca = chart.value_axis, chart.category_axis
    va.visible = value_visible
    va.has_major_gridlines = grid
    if grid:
        va.major_gridlines.format.line.color.rgb = rgb("D3E7F7")
        va.major_gridlines.format.line.width = Pt(0.75)
    va.format.line.fill.background()
    va.major_tick_mark = XL_TICK_MARK.NONE
    va.tick_labels.font.size = Pt(cat_size)
    if vmin is not None:
        va.minimum_scale = vmin
    if vmax is not None:
        va.maximum_scale = vmax
    if unit:
        va.major_unit = unit
    ca.format.line.color.rgb = rgb("9FC3E3")
    ca.major_tick_mark = XL_TICK_MARK.NONE
    ca.tick_labels.font.size = Pt(cat_size)
    ca.tick_labels.font.color.rgb = rgb(NAVY)


def xy_axes(chart, xmin, xmax, xunit, ymin, ymax, yunit, size=9) -> None:
    for ax, lo, hi, unit in ((chart.category_axis, xmin, xmax, xunit), (chart.value_axis, ymin, ymax, yunit)):
        ax.minimum_scale, ax.maximum_scale, ax.major_unit = lo, hi, unit
        ax.major_tick_mark = XL_TICK_MARK.OUTSIDE
        ax.tick_labels.font.size = Pt(size)
        ax.tick_labels.font.color.rgb = rgb(NAVY)
        ax.format.line.color.rgb = rgb("9FC3E3")
    chart.value_axis.has_major_gridlines = True
    chart.value_axis.major_gridlines.format.line.color.rgb = rgb("D3E7F7")
    chart.category_axis.has_major_gridlines = False


def line_series(ser, color, width=2.0, dash=False) -> None:
    ser.format.line.color.rgb = rgb(color)
    ser.format.line.width = Pt(width)
    if dash:
        ser.format.line.dash_style = MSO_LINE_DASH_STYLE.DASH
    ser.smooth = False
    ser.marker.style = XL_MARKER_STYLE.NONE


def series_fill(series, color: str) -> None:
    series.format.fill.solid()
    series.format.fill.fore_color.rgb = rgb(color)
    series.format.line.fill.background()


def point_fill(point, color: str) -> None:
    point.format.fill.solid()
    point.format.fill.fore_color.rgb = rgb(color)


def data_labels(plot, fmt=None, pos=XL_LABEL_POSITION.OUTSIDE_END, color=NAVY, size=9.5, bold=True):
    plot.has_data_labels = True
    dl = plot.data_labels
    if fmt:
        dl.number_format = fmt
        dl.number_format_is_linked = False
    dl.position = pos
    dl.font.size = Pt(size)
    dl.font.bold = bold
    dl.font.color.rgb = rgb(color)
    return dl


# ---------------------------------------------------------------- presentation scaffolding
def logo_path(kind: str) -> pathlib.Path:
    if ORIGINAL_LOGOS.is_dir():
        for f in sorted(ORIGINAL_LOGOS.iterdir()):
            if f.suffix.lower() in (".png", ".jpg", ".jpeg") and f.stem.lower().startswith(kind):
                return f
    return BRAND / {"teliport": "teliport_s4.png", "tata": "tata_elxsi.png"}[kind]


def setup_theme(prs) -> None:
    master = prs.slide_master
    theme = master.part.part_related_by(RT.THEME)
    root = etree.fromstring(theme.blob)
    ns = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    scheme = root.find(".//a:clrScheme", ns)
    scheme.set("name", "VoltTwin Teliport")
    colours = dict(dk1=NAVY, lt1=WHITE, dk2=BLUE_D, lt2=PANEL, accent1=BLUE, accent2=SKY, accent3=ORANGE,
                   accent4=GREEN, accent5=RED, accent6=S_A, hlink=BLUE, folHlink=MUTED)
    for key, val in colours.items():
        el = scheme.find(f"a:{key}", ns)
        for child in list(el):
            el.remove(child)
        etree.SubElement(el, qn("a:srgbClr"), val=val)
    fs = root.find(".//a:fontScheme", ns)
    fs.set("name", "VoltTwin Teliport")
    fs.find("a:majorFont/a:latin", ns).set("typeface", "Poppins")
    fs.find("a:minorFont/a:latin", ns).set("typeface", "Poppins Medium")
    root.set("name", "VoltTwin Teliport")
    theme._blob = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)

    # Default template is 4:3; stretch master and layout placeholders to the 16:9 canvas.
    k = SW / 10.0
    for container in [master, *master.slide_layouts]:
        for shp in container.shapes:
            if shp.left is not None and shp.width is not None:
                shp.left, shp.width = int(shp.left * k), int(shp.width * k)
    title_style = master._element.find(qn("p:txStyles")).find(qn("p:titleStyle"))
    lvl1 = title_style.find(qn("a:lvl1pPr"))
    lvl1.set("algn", "l")
    defrpr = lvl1.find(qn("a:defRPr"))
    defrpr.set("sz", "2200")
    defrpr.set("b", "1")
    layout = prs.slide_layouts[5]
    ph = layout.placeholders[0]
    ph.left, ph.top, ph.width, ph.height = In(0.24), In(0), In(BAND_W - 0.3), In(BAND_H)
    body_pr = ph._element.txBody.find(qn("a:bodyPr"))
    body_pr.set("anchor", "ctr")


class Deck:
    def __init__(self) -> None:
        self.prs = Presentation()
        self.prs.slide_width, self.prs.slide_height = In(SW), In(SH)
        setup_theme(self.prs)
        cp = self.prs.core_properties
        cp.title = "VoltTwin Studio · Teliport Season 4 · Case Study 2"
        cp.subject = "Round 2 pitch deck"
        cp.author = cp.last_modified_by = "Team OCEANX"
        cp.keywords = "battery module, digital twin, Teliport, Tata Elxsi"
        self.tata = logo_path("tata")
        self.teliport = logo_path("teliport")

    def new_slide(self):
        Ctx.slide_no += 1
        return self.prs.slides.add_slide(self.prs.slide_layouts[5])

    def set_title(self, s, title, x=0.24, y=0.0, w=BAND_W - 0.3, h=BAND_H, size=22, color=WHITE, anchor="m",
                  align="l"):
        t = s.shapes.title
        t.left, t.top, t.width, t.height = In(x), In(y), In(w), In(h)
        tf = t.text_frame
        tf.word_wrap = True
        tf.auto_size = MSO_AUTO_SIZE.NONE
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        tf.vertical_anchor = ANCHOR[anchor]
        paras = [P(B(title, size=size, color=color), align=align)]
        fill_paragraphs(tf, paras, {**BODY, **BOLD, "size": size, "color": color})
        check("Title", paras, {**BODY, **BOLD, "size": size}, w, h, limit=1.0)
        return t

    def band(self, s, title) -> None:
        bar = box(s, 0, 0, BAND_W, BAND_H, fill=SKY, name="Title band")
        send_to_back(s, bar)
        self.set_title(s, title.upper())
        tw, th = Image.open(self.tata).size
        h = 0.5
        w = h * tw / th
        picture(s, self.tata, BAND_W + (SW - BAND_W - w) / 2, (BAND_H - h) / 2 + 0.01, w, h, name="Logo Tata Elxsi",
                alt="Tata Elxsi logo")

    def nav(self, s, tab) -> None:
        connector(s, 0, NAV_Y, SW, NAV_Y, color=NAV, width=1.0, tail=False, name="Section bar rule")
        colw = SW / len(TABS)
        st = dict(**BOLD, size=9, color=NAVY)
        for i, lab in enumerate(TABS):
            x = i * colw
            act = lab == tab
            text(s, x, NAV_Y + 0.04, colw, 0.27, [P(B(lab, size=9, color=BLUE_D if act else NAVY), align="c")],
                 anchor="m", name=f"Section {lab}{' (active)' if act else ''}", chk=False)
            if act:
                lw = FONTS.width(lab, st) / 72 + 0.3
                box(s, x + (colw - lw) / 2, NAV_Y - 0.035, lw, 0.07, fill=NAV, name="Active section marker")

    def content(self, title, tab=None, notes=None):
        s = self.new_slide()
        self.band(s, title)
        if tab:
            self.nav(s, tab)
        if notes:
            s.notes_slide.notes_text_frame.text = notes
        return s

    def save(self) -> None:
        self.prs.save(OUT)


def send_to_back(s, shp) -> None:
    tree = s.shapes._spTree
    tree.remove(shp._element)
    tree.insert(2, shp._element)


def callout_list(s, x, y, w, items, start=1, size=9.5, gap=0.1, d=0.25, bottom=None, name="Callout"):
    """Numbered badge + text rows; returns the y after the last row."""
    for k, runs in enumerate(items):
        runs = runs if isinstance(runs, list) else [R(runs)]
        hgt, _ = text_height([P(*runs)], {**BODY, "size": size}, w - d - 0.1)
        badge(s, x + d / 2, y + max(hgt, d) / 2, start + k, d=d)
        text(s, x + d + 0.1, y + max(0.0, (d - hgt) / 2) - 0.02, w - d - 0.1, hgt + 0.1, [P(*runs)], {"size": size},
             name=f"{name} {start + k}")
        y += max(hgt, d) + gap
    if bottom and y - gap > bottom + 0.01:
        WARNINGS.append(f"slide {Ctx.slide_no:02d} [{name}] list ends at {y - gap:.2f}, planned {bottom:.2f}")
    return y


# ================================================================ slides
def slide_title(d: Deck) -> None:
    s = d.new_slide()
    bg = picture(s, BRAND / "s4_title_bg.png", 0, 0, SW, SH, name="Season 4 background",
                 alt="Teliport Season 4 background with the Tata Elxsi logo and the line Think. Build. Create. Win")
    send_to_back(s, bg)
    pw_, ph_ = Image.open(d.teliport).size
    picture(s, d.teliport, 0.42, 0.3, 0.6 * pw_ / ph_, 0.6, name="Logo Teliport Season 4", alt="Teliport Season 4 logo")
    cx, w = 3.15, 7.0
    text(s, cx, 0.98, w, 0.3, [P(B("TELIPORT SEASON 4  ·  CASE STUDY 2  ·  ROUND 2", size=12, color=BLUE, spc=1.0),
                                 align="c")], name="Title eyebrow")
    t = d.set_title(s, "VOLTTWIN STUDIO", x=cx - 0.4, y=1.3, w=w + 0.8, h=1.0, size=54, color="1E88E5", align="c")
    shadow(t, blur=2, dist=3, alpha=35, color=BLUE_D)
    text(s, cx, 2.32, w, 0.44, [P(B("TEST A BATTERY MODULE BEFORE YOU BUILD IT", size=19, color=NAVY), align="c")],
         name="Subtitle")
    text(s, cx + 0.4, 2.8, w - 0.8, 0.32,
         [P(R("A reusable digital platform for designing battery energy systems", size=12.5, color=MUTED), align="c")],
         name="Platform line")
    hero = SHOTS / "s5_home_hero.png"
    hh = 2.3
    iw, ih = Image.open(hero).size
    hw = hh * iw / ih
    picture(s, hero, cx + (w - hw) / 2, 3.25, hw, hh, name="Exploded module from the app",
            alt="VoltTwin home screen: exploded view of the 13S9P module with 117 cells, BMS board, busbars and enclosure")
    text(s, cx, 5.66, w, 0.3, [P(B("TEAM OCEANX", size=13, color=BLUE, spc=1.5), align="c")], name="Team label")
    text(s, cx - 0.5, 5.96, w + 1.0, 0.38,
         [P(B("Aditya Aniket Jena  |  Gunjan Shrivastava  |  Himanshu Tripathi", size=15, color="1E88E5"), align="c")],
         name="Team names")
    s.notes_slide.notes_text_frame.text = (
        "VoltTwin Studio lets an engineer build a battery module on screen, charge it, and read every cell before "
        "ordering hardware. Team OCEANX: Aditya Aniket Jena, Gunjan Shrivastava, Himanshu Tripathi.")


def slide_problem(d: Deck) -> None:
    s = d.content("Subsystem-wise problem and root-cause analysis", tab="PROBLEM IDENTIFICATION",
                  notes="The brief's core tension: improving one parameter hurts others. Six coupled subsystems, what "
                        "goes wrong in each, what a design tool needs, how today's tools line up, and our scope.")
    text(s, LM, 0.7, 9, 0.3, [P(B("WHERE A BATTERY MODULE DESIGN GOES WRONG: SIX COUPLED SUBSYSTEMS", size=11.5))],
         name="Problem section label")
    cols = [
        ("ELECTRICAL", "zap",
         ["S×P count sets voltage, capacity and current per cell",
          "Mismatched cells share current unevenly"],
         ["Per-cell current from a Kirchhoff balance", "Voltage window checked before any run"]),
        ("THERMAL", "thermometer",
         ["Heat grows with current squared (I²R)", "Centre cells run hotter than edge cells"],
         ["One thermal node per cell, linked to neighbours", "Peak and spread, not a pack average"]),
        ("MECHANICAL", "box",
         ["Busbars, holders and enclosure add mass", "A cooler layout can break the mass limit"],
         ["Mass, size and cost from an itemised BOM", "3D edits that rebuild the thermal model"]),
        ("SENSING", "radar",
         ["A few probes can miss the hottest cell", "Probe positions are often guessed"],
         ["Probes tied to cell IDs in the 3D layout", "Hotspot shown against probe readings"]),
        ("PROTECTION", "shield-check",
         ["The BMS derates current near the limit", "Derating stretches charge time; hand maths ignores it"],
         ["Warn, derate and cutoff inside the simulation", "Current limit on every parallel branch"]),
        ("CONTROL & ENERGY", "battery-charging",
         ["CC–CV current falls as the cell fills", "Usable energy depends on the voltage window"],
         ["Transient CC–CV charge, C/20 taper", "Energy in, checked independently"]),
    ]
    gap = 0.14
    cw = (CW - gap * 5) / 6
    y0 = 1.0
    for i, (title, ic, probs, needs) in enumerate(cols):
        x = LM + i * (cw + gap)
        pill(s, x, y0, cw - 0.05, title, h=0.34, size=11)
        icon_circle(s, ic, x + cw / 2, y0 + 0.73, d=0.56)
        sy = y0 + 1.1
        subpill(s, x + (cw - 1.25) / 2, sy, "KEY PROBLEMS", w=1.25)
        text(s, x + 0.02, sy + 0.26, cw - 0.04, 0.8, [bl(B(t, size=9), after=1.5) for t in probs],
             name=f"{title} problems")
        ny = sy + 1.08
        subpill(s, x + (cw - 1.25) / 2, ny, "NEEDS", w=1.25)
        text(s, x + 0.02, ny + 0.26, cw - 0.04, 0.8, [bl(B(t, size=9), after=1.5) for t in needs],
             name=f"{title} needs")
        if i:
            divider(s, x - gap / 2, y0 + 0.45, ny + 1.04)
    # bottom band: tools table + brief/scope
    by = 4.36
    connector(s, LM, by - 0.08, RM, by - 0.08, color="5AA9EE", width=1.25, tail=False, name="Section divider")
    tw = 7.15
    pill(s, LM, by, tw - 2.2, "Current tools and alignment with the brief", size=11)
    tag(s, LM + tw - 2.08, by + 0.06, "TEAM ASSESSMENT · TO CONFIRM")
    rows = [["Tool", "What it does today", "Alignment"],
            ["Spreadsheet + datasheet", [B("Steady-state I²R and Q·Rth"), R(" hand estimates; fast, but blind to "
                                                                           "per-cell spread and the BMS")], "★"],
            ["MATLAB Simscape Battery", [R("Commercial "), B("electro-thermal pack blocks"),
                                         R("; paid licence and model-building effort")], "★★★"],
            ["PyBaMM", [B("Open-source electrochemical cell models"), R("; one cell, no BMS logic")], "★★"],
            ["liionpack", [R("PyBaMM add-on for "), B("packs of cells"), R("; scripted, no 3D layout or limit checks")],
             "★★★"],
            ]
    st = {(j, 2): dict(font="Inter", bold=True, color=ORANGE, size=11) for j in range(1, 5)}
    table(s, LM, by + 0.44, [1.85, tw - 1.85 - 1.0, 1.0], [0.28, 0.35, 0.35, 0.3, 0.35], rows, size=9,
          first_col=True, styles=st, align=["l", "c", "c"], name="Current tools table", plan_bottom=TAKE_Y - 0.08,
          margins=(0.06, 0.02, 0.06, 0.02))
    x2 = LM + tw + 0.22
    w2 = RM - x2
    pill(s, x2, by, w2, "What the brief asks · our scope", size=11)
    qw = 2.95
    panel(s, x2, by + 0.44, qw, TAKE_Y - 0.1 - by - 0.44, name="Brief quotes panel")
    text(s, x2 + 0.1, by + 0.5, qw - 0.2, TAKE_Y - 0.14 - by - 0.5,
         [P(R('"Improving one parameter, such as capacity or charging speed, may negatively affect temperature, '
              'safety, weight, battery life, or cost."', font="Poppins Medium", italic=True, size=9), after=1),
          P(B("Case Study 2, p. 2", size=8.5, color=BLUE), after=5),
          P(R('"A full battery pack is too large for a short hackathon, so the scope must remain manageable."',
              font="Poppins Medium", italic=True, size=9), after=1),
          P(B("Case Study 2, p. 2", size=8.5, color=BLUE))], name="Brief quotes")
    lx = x2 + qw + 0.12
    lw = RM - lx
    lim = [["Limit (all designs)", "Value"], ["Charge time", "≤ 90 min"], ["Module mass", "≤ 15 kg"],
           ["Peak cell temp.", "≤ 55 °C"], ["Usable energy", "≥ 1,800 Wh"], ["Nominal voltage", "45–51 V"]]
    table(s, lx, by + 0.44, [lw - 0.95, 0.95], [0.28] * 6, lim, size=9, first_col=True, align=["l", "r"],
          name="Scope limits", plan_bottom=TAKE_Y - 0.08, styles={(j, 1): dict(**BOLD) for j in range(1, 6)})
    takeaway(s, [R("Scope: a 48 V-class, ~2 kWh two-wheeler module, 35 °C, 10 → 100% SOC at 1C CC–CV. "),
                 R("One change ripples through all six subsystems; a spreadsheet sees one.", color=BLUE_D)],
             size=10.5)


def slide_solution(d: Deck) -> None:
    s = d.content("Proposed solution: VoltTwin Studio", tab="PROPOSED SOLUTION",
                  notes="One browser workflow from cell choice to a recommended module. Six steps; three kinds of "
                        "answer: per cell, per requirement, per watt-hour.")
    pill(s, LM, TOP, CW, "One browser workflow: from a datasheet to a recommended module", size=12)
    py, ph = TOP + 0.46, 2.38
    panel(s, LM, py, CW, ph, name="Pipeline panel")
    steps = [("Configure", "sliders-horizontal", ["Datasheet cell, S×P and 3D layout",
                                                  "Passive, forced air, plate or liquid cooling"]),
             ("Simulate", "cpu", ["Transient 1C CC–CV charge", "Current and temperature for every cell"]),
             ("Check", "list-checks", ["Fit, polarity, groups and probes", "BMS limits inside the loop"]),
             ("Compare", "git-compare", ["2–4 designs, one scenario", "The same five limits for all"]),
             ("Recommend", "trophy", ["Only designs that pass every limit rank", "Failed limits stay visible"]),
             ("Trace", "fingerprint", ["Run ID, design and scenario hashes", "CSV, HTML report and JSON"])]
    arrow_w = 0.3
    sw_ = (CW - 0.2 - arrow_w * 5) / 6
    for i, (t, ic, pts) in enumerate(steps):
        x = LM + 0.1 + i * (sw_ + arrow_w)
        icon(s, ic, x + (sw_ - 0.62) / 2, py + 0.14, 0.62)
        text(s, x, py + 0.82, sw_, 0.3, [P(B(f"{i + 1}. {t}", size=12, color=BLUE_D), align="c")], name=f"Step {t}")
        text(s, x + 0.04, py + 1.16, sw_ - 0.08, ph - 1.22, [bl(R(p, size=9.5), after=2) for p in pts],
             name=f"Step {t} text")
        if i < 5:
            tri_right(s, x + sw_ + arrow_w / 2, py + 0.45, vw=0.17, vh=0.24, name="Pipeline arrow")
    y2 = py + ph + 0.16
    h2 = TAKE_Y - 0.1 - y2
    # left: home screen
    hw = 2.62
    pill(s, LM, y2, hw + 0.4, "Who it is for", size=11)
    fh = frame_height(SHOTS / "s5_home_hero.png", 1.6)
    Frame(s, SHOTS / "s5_home_hero.png", LM, y2 + 0.44, 1.6, url="localhost:8770", name="home",
          alt="VoltTwin home screen: exploded 13S9P module with cover, BMS board, busbars, cell holders, 117 cells")
    text(s, LM + 1.7, y2 + 0.46, hw - 1.4, h2 - 0.5,
         [P(B("Battery pack engineers and students", size=9.5, color=BLUE_D), after=3),
          P(R("choosing cells, layout and cooling ", size=9.5), B("before they order a prototype.", size=9.5),
            after=5),
          P(R("Runs locally in a browser; Python solver on the same machine.", size=9, color=MUTED))],
         name="Audience text")
    if y2 + 0.44 + fh > TAKE_Y - 0.08:
        WARNINGS.append(f"slide {Ctx.slide_no:02d} home frame too tall ({fh:.2f})")
    # middle: three answers
    mx = LM + hw + 0.62
    mw = 4.95
    pill(s, mx, y2, mw, "Three answers a spreadsheet cannot give", size=11)
    answers = [("thermometer", "Every cell", "Current and temperature for each of 117–195 cells, tied to its place in "
                                             "the 3D layout"),
               ("list-checks", "Every requirement", "Pass or fail with margin: charge time, mass, peak temperature, "
                                                    "usable energy, voltage"),
               ("flame", "Every watt-hour", "Where the heat went: stored in cells, in the enclosure, or carried "
                                            "off by air")]
    ry = y2 + 0.48
    rh = (h2 - 0.48) / 3
    for ic, t, dsc in answers:
        icon_circle(s, ic, mx + 0.27, ry + rh / 2 - 0.02, d=0.46)
        text(s, mx + 0.6, ry, mw - 0.62, rh - 0.04, [P(B(t, size=10.5, color=BLUE_D)), P(R(dsc, size=9.5))],
             anchor="m", name=f"Answer {t}")
        ry += rh
    # right: KPI tiles
    kx = mx + mw + 0.22
    kw = RM - kx
    pill(s, kx, y2, kw, "At a glance", size=11)
    kpis = [("117–195", "cells per module, each with its own current and temperature"),
            ("≤ 0.36 s", "per full CC–CV charge solve (0.18–0.36 s)"),
            ("2–4", "designs per comparison under one scenario"),
            ("0", "paid licences: an open-source stack")]
    tw = (kw - 0.12) / 2
    th = (h2 - 0.48 - 0.12) / 2
    for i, (num, lab) in enumerate(kpis):
        x = kx + (i % 2) * (tw + 0.12)
        y = y2 + 0.48 + (i // 2) * (th + 0.12)
        panel(s, x, y, tw, th, fill=WHITE, line=GRID, name=f"KPI {num}")
        text(s, x + 0.08, y + 0.04, tw - 0.16, 0.42, [P(B(num, size=19, color=BLUE), align="c")], name=f"KPI {num}")
        text(s, x + 0.08, y + 0.46, tw - 0.16, th - 0.5, [P(R(lab, size=8.5), align="c")], name=f"KPI label {num}")
    takeaway(s, [R("VoltTwin turns a datasheet into a per-cell, BMS-aware charge simulation in under 0.4 s, "),
                 R("and keeps every number traceable to its source.", color=BLUE_D)])


def slide_proto1(d: Deck) -> None:
    s = d.content("Live prototype: build the module, charge it, read every cell", tab="PROPOSED SOLUTION",
                  notes="Captured from the running app on canonical presets. Left: the five steps. Centre: the workbench "
                        "with three designs. Right: the baseline at the end of its charge, hottest cell outlined.")
    lw = 2.85
    pill(s, LM, TOP, lw, "How a design is built", size=11)
    steps = [("Pick a datasheet cell", "Samsung INR21700-50E: 4.9 Ah, 3.63 V, 69.5 g"),
             ("Set topology and layout", "13S × 9P = 117 cells, arranged in 3D"),
             ("Preflight before solving", "Fit, polarity, groups, probes, mass and cost"),
             ("Charge it at 35 °C", "1C CC, then CV to C/20, BMS in the loop"),
             ("Read every cell", "Hottest cell C059: 43.48 °C at the end")]
    y = TOP + 0.48
    sh_, chev = 0.86, 0.3
    for i, (t, dt) in enumerate(steps):
        panel(s, LM, y, lw, sh_, fill=PANEL, line=GRID, name=f"Build step {i + 1}")
        badge(s, LM + 0.26, y + sh_ / 2, i + 1, d=0.3)
        text(s, LM + 0.5, y + 0.05, lw - 0.56, sh_ - 0.1, [P(B(t, size=10, color=BLUE_D)), P(R(dt, size=9))],
             anchor="m", name=f"Build step text {i + 1}")
        y += sh_
        if i < 4:
            tri_down(s, LM + lw / 2, y + 0.06, w=0.5, h=0.18)
            y += chev
    # centre: workbench
    cx = LM + lw + 0.2
    cw = 6.55
    pill(s, cx, TOP, cw, "Module workbench · live capture", size=11)
    f1 = Frame(s, SHOTS / "s1_workbench.png", cx, TOP + 0.46, cw, name="workbench",
               alt="Module workbench: Baseline 13S9P in 3D, design variants, inspector with Samsung INR21700-50E, "
                   "preflight 47.2 V, 44.1 Ah, 1.87 kWh, 10.39 kg")
    for n, (bx, by_) in enumerate([(205, 195), (1141, 390), (262, 742), (336, 345), (1250, 116)], start=1):
        badge(s, *f1.at(bx, by_), n)
    ky = TOP + 0.46 + f1.h + 0.14
    kh = TAKE_Y - 0.1 - ky
    kp = [("47.2 V", "nominal"), ("44.1 Ah", "capacity"), ("1.87 kWh", "usable"), ("10.39 kg", "module mass"),
          ("117", "cells")]
    kw = (cw - 4 * 0.1) / 5
    for i, (v, lab) in enumerate(kp):
        x = cx + i * (kw + 0.1)
        panel(s, x, ky, kw, kh, fill=WHITE, line=GRID, name=f"Preflight {lab}")
        text(s, x, ky + 0.03, kw, kh - 0.06, [P(B(v, size=15, color=BLUE), align="c"),
                                              P(R(lab, size=8.5, color=MUTED), align="c")], anchor="m",
             name=f"Preflight value {lab}")
    # right: results
    rx = cx + cw + 0.2
    rw = RM - rx
    pill(s, rx, TOP, rw, "Results · end of charge", size=11)
    f2w = 1.58
    f2 = Frame(s, SHOTS / "s2_results_cells.png", rx, TOP + 0.46, f2w, url="results", name="results",
               alt="Cell temperature by position at 124:32 with C059 outlined at 43.48 °C, and the controller timeline "
                   "normal, warning, derating")
    badge(s, *f2.at(214, 164), 6, d=0.24)
    badge(s, *f2.at(196, 425), 7, d=0.24)
    callout_list(s, rx + f2w + 0.08, TOP + 0.5, rw - f2w - 0.08,
                 [[B("Hottest cell C059"), R(" outlined: 43.48 °C")], [B("BMS timeline:"), R(" normal → warning → "
                                                                                              "derating")]],
                 start=6, size=9, d=0.22, gap=0.16, bottom=TOP + 0.46 + f2.h, name="Results callout")
    yy = TOP + 0.46 + f2.h + 0.14
    subpill(s, rx, yy, "WHAT THE NUMBERS POINT TO", w=rw)
    callout_list(s, rx, yy + 0.32, rw,
                 [[B("Three candidate designs"), R(" in one workspace")],
                  [B("Datasheet cell:"), R(" Samsung INR21700-50E, 13S × 9P")],
                  [B("Live preflight"), R(" updates with every edit")],
                  [B("3D edits"), R(" rebuild the thermal network")],
                  [B("Run simulation:"), R(" each run gets its own ID")]],
                 size=9, d=0.22, gap=0.07, bottom=TAKE_Y - 0.08, name="Workbench callout")
    takeaway(s, [R("Captured from the running prototype on canonical presets. "),
                 R("Every run is saved with its own ID, so a judge can rerun exactly what we show.", color=BLUE_D)])


def slide_proto2(d: Deck) -> None:
    s = d.content("Live prototype: compare designs and trace every number", tab="PROPOSED SOLUTION",
                  notes="Same scenario, same limits for all three designs. Only Option A passes everything; failed "
                        "limits stay visible. Every run is hashed and every input keeps its source.")
    crop_t = (0, 128 / 1800, 0, 50 / 1800)
    a1 = 2652 / 1432
    a2 = 2880 / (1800 - 178)
    gap = 0.25
    hh = (CW - gap - 4 * Frame.INSET) / (a1 + a2)
    w1 = a1 * hh + 2 * Frame.INSET
    w2 = a2 * hh + 2 * Frame.INSET
    x2 = LM + w1 + gap
    pill(s, LM, TOP, w1, "Compare: one scenario, the same limits", size=11)
    pill(s, x2, TOP, w2, "Traceability: input → model → check", size=11)
    fy = TOP + 0.46
    f1 = Frame(s, SHOTS / "s3_compare.png", LM, fy, w1, url="compare", name="compare",
               alt="Compare view: recommendation Option A, six-axis trade-off radar and requirement margins for "
                   "Baseline, Option A and Option B")
    f2 = Frame(s, SHOTS / "s4c_traceability.png", x2, fy, w2, crop=crop_t, url="traceability", name="traceability",
               alt="Traceability log: inputs, models and requirement checks for the passive baseline; charge time "
                   "check failed in red")
    for n, (cx, cy) in enumerate([(135, 58), (200, 347), (890, 347)], start=1):
        badge(s, *f1.at(cx, cy), n)
    for n, (cx, cy) in enumerate([(592, 312), (182, 532), (1222, 241)], start=4):
        badge(s, *f2.at(cx, cy), n)
    y = fy + max(f1.h, f2.h) + 0.14
    h = TAKE_Y - 0.1 - y
    texts = [[B("Recommendation: Option A,"), R(" the only design that passes every requirement")],
             [B("Six-axis trade-off:"), R(" the best recorded design scores 100 on each axis")],
             [B("Requirement margins:"), R(" Baseline −38% on charge time, Option B −42% on mass")],
             [B("Run ID, design hash and scenario hash"), R(" kept with every run")],
             [B("Inputs → models → checks;"), R(" every input shows its source")],
             [B("One click exports"), R(" CSV, a standalone HTML report and validation JSON")]]
    for grp, (gx, gw) in enumerate([(LM, w1), (x2, w2)]):
        panel(s, gx, y, gw, h, name=f"Callout panel {grp + 1}")
        cw_ = (gw - 0.2 - 0.24) / 3
        for k in range(3):
            n = grp * 3 + k + 1
            cx = gx + 0.1 + k * (cw_ + 0.12)
            badge(s, cx + 0.13, y + 0.2, n, d=0.25)
            text(s, cx + 0.32, y + 0.07, cw_ - 0.32, h - 0.12, [P(*texts[n - 1])], {"size": 9},
                 name=f"Compare callout {n}")
    takeaway(s, [R("Failed designs are never hidden: "),
                 R("Baseline fails on charge time, Option B on mass, and both stay on screen with their margins.",
                   color=BLUE_D)])


def slide_architecture(d: Deck) -> None:
    s = d.content("System architecture: one design file drives every model", tab="ENGINEERING",
                  notes="Inputs become one versioned design contract. The solver couples electrical, thermal and BMS "
                        "models; every run is stored immutably with design and scenario hashes, and exported.")
    dw = 9.05
    pill(s, LM, TOP, dw, "Software architecture and data flow", size=11.5)
    py = TOP + 0.46
    ph = TAKE_Y - 0.1 - py
    panel(s, LM, py, dw, ph, fill="F4FAFE", line=GRID, name="Architecture panel")
    # browser lane on top
    lane = text(s, LM + 0.12, py + 0.1, dw - 0.24, 0.36,
                [P(B("BROWSER  ", size=9.5, color=WHITE), R("React 18 + TypeScript · Three.js 3D workbench · results, "
                                                           "comparison and report views", size=9.5, color=WHITE),
                   align="c")], fill=BLUE, radius=0.05, anchor="m", name="Browser lane")
    # inputs column
    ix, iw = LM + 0.14, 1.55
    inputs = ["Cell datasheet", "S×P + 3D layout", "Cooling + ambient", "Requirement limits", "BMS settings"]
    iy0 = py + 0.72
    ih, ig = 0.5, 0.17
    in_boxes = []
    for k, t in enumerate(inputs):
        b = text(s, ix, iy0 + k * (ih + ig), iw, ih, [P(B(t, size=9.5, color=NAVY), align="c")], fill=BOX_IN,
                 line=BOX_IN_LINE, anchor="m", name=f"Input {t}")
        in_boxes.append(b)
    # contract
    kx, kw = ix + iw + 0.32, 1.12
    ktop = iy0
    kh = 5 * ih + 4 * ig
    contract = text(s, kx, ktop, kw, kh, [P(B("DESIGN CONTRACT", size=9.5, color=BLUE_D), align="c", after=4),
                                          P(R("versioned JSON", size=9), align="c", after=4),
                                          P(R("stable cell IDs", size=9), align="c", after=4),
                                          P(R("a source for every field", size=9), align="c")],
                    fill=PANEL2, line=BLUE, line_w=1.25, anchor="m", inset=(0.06, 0.05, 0.06, 0.05),
                    name="Design contract")
    for b in in_boxes:
        link(s, b, 3, contract, 1, name="Input arrow")
    # solver region (dashed)
    sx = kx + kw + 0.32
    sw_ = 3.4
    sy = ktop - 0.1
    sh_ = kh + 0.2
    box(s, sx, sy, sw_, sh_, fill="E6F3FD", line=NAVY, dash=True, line_w=1.0, name="Solver region")
    text(s, sx + 0.1, sy + 0.04, sw_ - 0.2, 0.26, [P(B("SOLVER · NumPy + SciPy", size=9.5, color=NAVY), align="c")],
         name="Solver label")
    pre = text(s, sx + 0.15, sy + 0.34, sw_ - 0.3, 0.42, [P(B("Preflight checks", size=9.5), align="c"),
                                                          P(R("fit · polarity · groups · probes · BOM", size=8.5),
                                                            align="c")],
               fill=BOX_GR, line=BOX_GR_LINE, anchor="m", name="Preflight block")
    gw = (sw_ - 0.45) / 2
    gy = sy + 0.98
    el = text(s, sx + 0.15, gy, gw, 0.95, [P(B("Electrical network", size=9.5), align="c"),
                                           P(R("OCV(SOC), R per cell, parallel balance", size=8.5), align="c")],
              fill=BOX_GR, line=BOX_GR_LINE, anchor="m", inset=(0.05, 0.03, 0.05, 0.03), name="Electrical block")
    th = text(s, sx + 0.3 + gw, gy, gw, 0.95, [P(B("Thermal network", size=9.5), align="c"),
                                               P(R("node per cell + enclosure; 118 nodes, 329 links", size=8.5),
                                                 align="c")],
              fill=BOX_GR, line=BOX_GR_LINE, anchor="m", inset=(0.05, 0.03, 0.05, 0.03), name="Thermal block")
    bms = text(s, sx + 0.15, gy + 1.22, sw_ - 0.3, 0.6, [P(B("BMS controller", size=9.5), align="c"),
                                                         P(R("CC–CV · warn → derate → cutoff", size=8.5), align="c")],
               fill=BOX_OR, line=BOX_OR_LINE, anchor="m", name="BMS block")
    ref = text(s, sx + 0.15, sy + sh_ - 0.62, sw_ - 0.3, 0.5,
               [P(B("PyBaMM reference cell", size=9.5), align="c"),
                P(R("LG M50 (Chen2020) single-cell check", size=8.5), align="c")],
               fill=WHITE, line=MUTED, dash=True, anchor="m", name="PyBaMM block")
    link(s, contract, 3, pre, 1, name="Contract to preflight")
    link(s, pre, 2, el, 0, name="Preflight to electrical")
    link(s, pre, 2, th, 0, name="Preflight to thermal")
    link(s, el, 3, th, 1, name="Electrical heats thermal")
    link(s, el, 2, bms, 0, name="Electrical to BMS")
    link(s, bms, 0, th, 2, name="BMS reads temperature")
    # outputs
    ox = sx + sw_ + 0.32
    ow = LM + dw - 0.14 - ox
    outs = ["Per-cell results", "Requirement checks", "Heat balance", "SQLite run store", "CSV · HTML · JSON"]
    out_boxes = []
    for k, t in enumerate(outs):
        b = text(s, ox, iy0 + k * (ih + ig), ow, ih, [P(B(t, size=9.5, color=WHITE), align="c")], fill=BLUE_D,
                 anchor="m", name=f"Output {t}")
        out_boxes.append(b)
    for b in out_boxes:
        link(s, b, 1, th if b is out_boxes[2] else bms, 3, tail=False, name="Output link")
    text(s, LM + 0.14, py + ph - 0.42, dw - 0.28, 0.34,
         [P(B("API  ", size=9.5, color=BLUE_D), R("FastAPI job supervisor · 2 solver worker processes · immutable runs "
                                                 "with design hash and scenario hash", size=9.5), align="c")],
         fill=WHITE, line=GRID, anchor="m", name="API lane")
    _ = lane
    # right: technology stack
    rx = LM + dw + 0.2
    rw = RM - rx
    pill(s, rx, TOP, rw, "Technology stack", size=11.5)
    stack = [("code", "React 18 + TypeScript + Vite", "UI, charts and reports in one same-origin build"),
             ("box", "Three.js", "exploded module, per-cell picking"),
             ("server", "FastAPI", "jobs, preflight, exports"),
             ("sigma", "NumPy + SciPy", "sparse backward-Euler thermal solve"),
             ("flask-conical", "PyBaMM", "electrochemical reference cell"),
             ("database", "SQLite", "immutable runs, compressed arrays"),
             ("bot", "Playwright", "11-step browser walkthrough")]
    yy = TOP + 0.5
    rowh = (ph - 0.05) / len(stack)
    for ic, t, dsc in stack:
        icon(s, ic, rx + 0.04, yy + (rowh - 0.42) / 2, 0.42)
        text(s, rx + 0.58, yy, rw - 0.6, rowh, [P(B(t, size=10, color=BLUE_D)), P(R(dsc, size=9))], anchor="m",
             name=f"Stack {t}")
        yy += rowh
    takeaway(s, [R("Changed since Round 1: "), R("Next.js → Vite + React, MongoDB → SQLite, and steady-state Q·Rth → a "
                                                  "transient per-cell network", color=BLUE_D),
                 R(" (kept as a hand check: 70.23 W).")])


def slide_engineering(d: Deck, sample: dict) -> None:
    s = d.content("Engineering model: electrical, thermal and BMS coupled", tab="ENGINEERING",
                  notes="Kirchhoff per parallel group, one thermal node per cell, BMS in the loop. The baseline frames "
                        "show the BMS holding the hottest cell just under 44 °C by cutting current to 15.3 A.")
    arrow = 0.62
    pw = (CW - 2 * arrow) / 3
    ph = 2.72
    eqs = [
        ("ELECTRICAL · EACH PARALLEL GROUP",
         [("Group conductance and EMF", ["G = Σ 1/R_i", "E* = Σ(E_i/R_i) / G"]),
          ("Terminal voltage, branch current", ["V = E* − I/G", "I_i = (E_i − V) / R_i"])],
         [B("Mismatched cells"), R(" drive circulating current. R is constant: 25 mΩ (50E), 18 mΩ (LFP).")]),
        ("THERMAL · ONE NODE PER CELL",
         [("Per-cell energy balance", ["C_i dT_i/dt = I_i^2R_i + Σ_j G_{ij}(T_j − T_i)",
                                       "+ G_a(T_a − T_i) + G_b(T_b − T_i)"]),
          ("Time integration", ["Backward Euler, sparse solve, step ≤ 2 s"])],
         [B("Neighbour conduction,"), R(" shielded convection, enclosure node: 118 nodes, 329 links (baseline).")]),
        ("PROTECTION · BMS IN THE LOOP",
         [("Charge protocol", ["1C constant current, then CV to C/20"]),
          ("Thermal guard", ["Warn within 5 °C of the limit", "Derate linearly within 3 °C (10% floor)",
                             "Cut off at the limit"])],
         [B("Current limit"), R(" enforced for every parallel branch, every step.")]),
    ]
    for i, (title, blocks, note) in enumerate(eqs):
        x = LM + i * (pw + arrow)
        panel(s, x, TOP, pw, ph, fill=PANEL, line=GRID, name=f"Model panel {i + 1}")
        subpill(s, x + 0.1, TOP + 0.1, title, size=9.5, h=0.26, w=pw - 0.2)
        yy = TOP + 0.46
        for sub, lines in blocks:
            tri_right(s, x + 0.2, yy + 0.12, vw=0.16, vh=0.2, grad=True, name="Heading triangle")
            text(s, x + 0.34, yy, pw - 0.44, 0.25, [P(B(sub, size=10, color=BLUE_D))], name=f"Model heading {sub}")
            yy += 0.27
            is_eq = i < 2 and sub != "Time integration"
            st = dict(font="Inter Medium", size=11, color=NAVY) if is_eq else dict(size=9.5)
            paras = [P(*eq(ln, **st), align="c" if is_eq else "l", after=1) if is_eq else bl(R(ln, size=9.5), after=1)
                     for ln in lines]
            hgt, _ = text_height(paras, {**BODY, **st}, pw - 0.5)
            text(s, x + 0.25, yy, pw - 0.4, hgt + 0.06, paras, st, name=f"Model lines {sub}")
            yy += hgt + 0.1
        nh, _ = text_height([P(*note)], {**BODY, "size": 9}, pw - 0.3)
        text(s, x + 0.15, TOP + ph - nh - 0.12, pw - 0.3, nh + 0.04, [P(*note)], {"size": 9}, name=f"Model note {i + 1}")
        if yy > TOP + ph - nh - 0.12:
            WARNINGS.append(f"slide {Ctx.slide_no:02d} model panel {i + 1} crowded ({yy:.2f})")
        if i < 2:
            chevrons(s, x + pw + (arrow - 0.51) / 2, TOP + ph / 2, n=3)
    # bottom: baseline time series from the app's own sample run
    frames = sample["designs"][0]["frames"]
    t = [f["t"] for f in frames]
    y2 = TOP + ph + 0.16
    h2 = TAKE_Y - 0.1 - y2
    cw1 = 4.4
    pill(s, LM, y2, cw1, "Baseline: hottest and coolest cell (°C)", size=10.5)
    data = XyChartData()
    for name, vals in (("Hottest cell", [f["maxC"] for f in frames]), ("Coolest cell", [f["minC"] for f in frames]),
                       ("Derating starts 42 °C", [42.0, 42.0]), ("Charge limit 45 °C", [45.0, 45.0])):
        ser = data.add_series(name)
        xs = t if len(vals) == len(t) else [0, 125]
        for xv, yv in zip(xs, vals):
            ser.add_data_point(xv, yv)
    gf = s.shapes.add_chart(XL_CHART_TYPE.XY_SCATTER_LINES_NO_MARKERS, In(LM), In(y2 + 0.4), In(cw1), In(h2 - 0.4), data)
    gf.name = "Chart baseline temperatures"
    ch = gf.chart
    chart_frame(ch, legend=True, size=8.5)
    xy_axes(ch, 0, 125, 25, 34, 46, 2)
    for ser, (col, w, dash) in zip(ch.plots[0].series, ((RED, 2.25, False), (BLUE, 2.0, False), (ORANGE, 1.25, True),
                                                         (FAIL, 1.25, True))):
        line_series(ser, col, w, dash)
    cx2 = LM + cw1 + 0.2
    pill(s, cx2, y2, cw1, "Baseline: module charge current (A)", size=10.5)
    data = XyChartData()
    ser = data.add_series("Charge current")
    for f in frames:
        ser.add_data_point(f["t"], round(-f["currentA"], 2))
    gf = s.shapes.add_chart(XL_CHART_TYPE.XY_SCATTER_LINES_NO_MARKERS, In(cx2), In(y2 + 0.4), In(cw1), In(h2 - 0.4),
                            data)
    gf.name = "Chart baseline current"
    ch = gf.chart
    chart_frame(ch, legend=False, size=8.5)
    xy_axes(ch, 0, 125, 25, 0, 50, 10)
    line_series(ch.plots[0].series[0], BLUE, 2.25)
    text(s, cx2 + 1.3, y2 + 0.5, cw1 - 1.4, 0.5,
         [P(B("44.1 A (1C) → 15.3 A", size=9, color=BLUE_D), align="r"),
          P(R("settles near 15.3 A until 112 min", size=8.5, color=MUTED), align="r")], name="Current annotation")
    # right: BMS stages
    rx = cx2 + cw1 + 0.2
    rw = RM - rx
    pill(s, rx, y2, rw, "How the BMS shapes the charge", size=10.5)
    stages = [("NORMAL", "1C CC at 44.1 A; hottest cell 35 → 40 °C in ≈ 10 min"),
              ("WARNING", "hottest cell within 5 °C of the 45 °C charge limit"),
              ("DERATING", "above 42 °C current falls to 15.3 A, holding 43.96 °C"),
              ("CV TAPER", "current tapers to C/20 (2.2 A); charge ends at 124.5 min")]
    sy = y2 + 0.44
    gap = 0.1
    bh = (h2 - 0.44 - 3 * gap) / 4
    cols = [GREEN, YELLOW, ORANGE, BLUE]
    for k, (lab, dsc) in enumerate(stages):
        yk = sy + k * (bh + gap)
        panel(s, rx, yk, rw, bh, fill=WHITE, line=GRID, name=f"BMS stage {lab}")
        text(s, rx + 0.06, yk + (bh - 0.24) / 2, 0.95, 0.24, [P(B(lab, size=8.5, color=WHITE if k != 1 else NAVY),
                                                             align="c")],
             fill=cols[k], radius=0.04, anchor="m", name=f"BMS label {lab}", chk=False)
        text(s, rx + 1.08, yk + 0.02, rw - 1.12, bh - 0.04, [P(R(dsc, size=8.5))], anchor="m", name=f"BMS text {lab}")
    takeaway(s, [R("Hand maths put the baseline at 59.6 °C. With the BMS in the loop the cells peak at 43.96 °C "),
                 R("and the charge stretches to 124.5 min: the real failure is charge time.", color=BLUE_D)])


def slide_verification(d: Deck) -> None:
    s = d.content("Validation: every run checks its own physics", tab="RESULTS & VALIDATION",
                  notes="Each run checks its own energy and heat balance and current conservation; an independent "
                        "quadrature agrees within 0.47 Wh. 69 Python tests, 12 JS test groups, an 11-step walkthrough.")
    lw = 4.15
    pill(s, LM, TOP, lw, "Every run is checked", size=11)
    checks_ = [[B("Energy:"), R(" solver and an independent quadrature agree within 0.47 Wh (of 1,944–1,984 Wh)")],
               [B("Heat closes:"), R(" Baseline 34.6 Wh = 16.1 in cells + 0.2 in the enclosure + 18.3 to air")],
               [B("Current conserved"), R(" in every parallel group, every step")],
               [B("Benchmarks:"), R(" one-node analytical, energy conservation, flat-OCV energy, 2 s vs 0.25 s step")],
               [B("Recorded cell mapping:"), R(" 117 unique cell IDs, finite arrays, ordered timestamps")]]
    yy = TOP + 0.5
    for c in checks_:
        hgt, _ = text_height([P(*c)], {**BODY, "size": 9.5}, lw - 0.4)
        check_icon(s, LM + 0.02, yy + 0.01)
        text(s, LM + 0.32, yy, lw - 0.34, hgt + 0.05, [P(*c)], {"size": 9.5}, name="Check item")
        yy += max(hgt, 0.22) + 0.1
    ty = max(yy + 0.04, 3.6)
    pill(s, LM, ty, lw, "Test suites", size=11)
    suites = [("test-tube-diagonal", "69 Python tests", "domain contracts, geometry, numerics, PyBaMM, API jobs"),
              ("code", "12 JavaScript test groups", "layouts, diagnostics, credibility"),
              ("bot", "11-step browser walkthrough", "configure → simulate → compare → export, 0 page errors")]
    ry = ty + 0.46
    rh = (TAKE_Y - 0.1 - ry) / 3
    for ic, t, dsc in suites:
        icon_circle(s, ic, LM + 0.26, ry + rh / 2, d=0.44)
        text(s, LM + 0.58, ry, lw - 0.6, rh, [P(B(t, size=10, color=BLUE_D)), P(R(dsc, size=9))], anchor="m",
             name=f"Suite {t}")
        ry += rh
    if ty + 0.46 + 3 * 0.5 > TAKE_Y:
        WARNINGS.append(f"slide {Ctx.slide_no:02d} test suites crowded")
    # middle: energy table + validation screen
    mx = LM + lw + 0.2
    mw = 4.55
    pill(s, mx, TOP, mw, "Energy: solver vs independent check", size=11)
    rows = [["Design", "Frames", "Solver Wh", "Check Wh", "Δ Wh"],
            ["Baseline", "256", "1,971.34", "1,970.91", "0.43"],
            ["Option A", "171", "1,983.59", "1,983.13", "0.46"],
            ["Option B", "116", "1,944.32", "1,944.47", "−0.15"]]
    xs, ys = table(s, mx, TOP + 0.46, [1.05, 0.72, 0.99, 0.99, 0.8], [0.3, 0.3, 0.3, 0.3], rows, size=9.5,
                   first_col=True, align=["l", "r", "r", "r", "r"], name="Energy check table")
    for j in range(1, 4):
        dot(s, xs[4] + 0.15, (ys[j] + ys[j + 1]) / 2, GREEN, d=0.14)
    vy = ys[-1] + 0.16
    crop = (530 / 2880, 833 / 1800, (2880 - 2250) / 2880, (1800 - 1261) / 1800)
    f = Frame(s, SHOTS / "s6_validation.png", mx, vy, mw, crop=crop, url="validation", name="validation",
              alt="Validation evidence panel: 7 passed, 10 source-backed, physical calibration pending")
    by_ = vy + f.h + 0.1
    text(s, mx, by_, mw, TAKE_Y - 0.1 - by_,
         [bl(B("7 consistency checks"), R(" passed on this run"), bullet="▶"),
          bl(B("10 parameters"), R(" backed by a named source"), bullet="▶"),
          bl(B("Physical calibration: pending"), R(", stated on screen"), bullet="▶")], {"size": 9.5},
         name="Validation bullets")
    # right: heat balance chart
    rx = mx + mw + 0.2
    rw = RM - rx
    pill(s, rx, TOP, rw, "Where each design's heat went (Wh)", size=11)
    data = CategoryChartData()
    data.categories = ["Baseline", "Option A", "Option B"]
    data.add_series("Stored in cells", (16.147, 8.749, 27.212))
    data.add_series("Enclosure", (0.217, 0.026, 0.346))
    data.add_series("Carried off by air", (18.281, 38.096, 6.679))
    ch_h = 3.3
    gf = s.shapes.add_chart(XL_CHART_TYPE.BAR_STACKED, In(rx), In(TOP + 0.44), In(rw), In(ch_h), data)
    gf.name = "Chart heat balance"
    ch = gf.chart
    chart_frame(ch, legend=True)
    quiet_axes(ch, grid=True, vmin=0, vmax=50, unit=10)
    ch.category_axis.reverse_order = True
    plot = ch.plots[0]
    plot.gap_width = 45
    plot.overlap = 100
    for ser, col in zip(plot.series, (RED, ORANGE, SKY)):
        series_fill(ser, col)
    data_labels(plot, "0.0", XL_LABEL_POSITION.CENTER, color=WHITE, size=9.5)
    plot.series[1].data_labels.show_value = False
    by2 = TOP + 0.44 + ch_h + 0.1
    panel(s, rx, by2, rw, TAKE_Y - 0.1 - by2, name="Heat notes panel")
    text(s, rx + 0.1, by2 + 0.06, rw - 0.2, TAKE_Y - 0.22 - by2,
         [bl(B("Option A:"), R(" forced air carries off 81% of its heat"), after=3),
          bl(B("Option B:"), R(" the heavier LFP pack stores 79% in its cells"), after=3),
          bl(B("Baseline:"), R(" passive cooling splits heat roughly half and half"))], {"size": 9.5},
         name="Heat notes")
    takeaway(s, [R("Energy agrees within 0.47 Wh (under 0.03%) for all three designs, "),
                 R("heat closes and current is conserved in every parallel group.", color=BLUE_D)])


def slide_results(d: Deck, sample: dict) -> None:
    s = d.content("Results: three designs, one scenario, the same limits", tab="RESULTS & VALIDATION",
                  notes="Three designs, one scenario. Baseline fails on charge time because the BMS derates near 45 °C; "
                        "Option B fails on mass. Option A passes all five: -34% charge time for +0.48 kg.")
    pill(s, LM, TOP, CW, "Design comparison · 35 °C ambient · 1C CC–CV · 10 → 100% SOC", size=11.5)
    hdr = ["Design", "Cells", "Cooling", "Nominal V", "Usable Wh", "Peak °C", "Spread °C", "Charge min", "Mass kg",
           "Volume L", "Cost CU", "Verdict"]
    rows = [hdr,
            [[B("Baseline"), R(" · 13S9P 50E", color=MUTED)], "117", "Passive", "47.2", "1,873", "43.96", "4.70",
             "124.5", "10.39", "5.65", "136.2", "FAIL · charge time"],
            [[B("Option A"), R(" · 13S9P 50E", color=MUTED)], "117", "Forced air", "47.2", "1,873", "43.09", "6.15",
             "82.0", "10.87", "5.65", "141.2", "PASS · all 5 limits"],
            [[B("Option B"), R(" · 15S13P LFP", color=MUTED)], "195", "Passive", "48.0", "1,853", "40.98", "1.52",
             "55.0", "21.26", "12.91", "139.2", "FAIL · mass"],
            ["Limit", "", "", "45–51", "≥ 1,800", "≤ 55", "", "≤ 90", "≤ 15", "", "", ""]]
    widths = [2.15, 0.62, 1.0, 0.98, 1.02, 0.92, 0.95, 1.02, 0.92, 0.9, 0.85, 0]
    widths[-1] = CW - sum(widths[:-1])
    styles = {(1, 11): dict(**BOLD, color=FAIL), (2, 11): dict(**BOLD, color=PASS), (3, 11): dict(**BOLD, color=FAIL),
              (1, 7): dict(**BOLD, color=FAIL), (3, 8): dict(**BOLD, color=FAIL)}
    for i in range(12):
        styles[(4, i)] = dict(**BOLD, color=BLUE_D)
    fills = {(1, 11): "FBE3E0", (2, 11): "E2F3DF", (3, 11): "FBE3E0", 4: PANEL2}
    xs, ys = table(s, LM, TOP + 0.46, widths, [0.36, 0.36, 0.36, 0.36, 0.3], rows, size=9.5, fills=fills,
                   styles=styles, first_col=True, align=["l", "c", "c"] + ["r"] * 8 + ["c"], name="Results table")
    # traffic lights on the five limited columns
    limited = {3: (True, True, True), 4: (True, True, True), 5: (True, True, True), 7: (False, True, True),
               8: (True, True, False)}
    for col, oks in limited.items():
        for j, ok in enumerate(oks, start=1):
            dot(s, xs[col] + 0.15, (ys[j] + ys[j + 1]) / 2, GREEN if ok else RED, d=0.15)
    y2 = ys[-1] + 0.18
    h2 = TAKE_Y - 0.1 - y2
    # margins chart
    w1 = 4.45
    pill(s, LM, y2, w1, "Margin to each limit (%)", size=11)
    data = CategoryChartData(number_format='+0"%";"−"0"%";0"%"')
    data.categories = ["Charge time", "Mass", "Peak temp.", "Usable energy", "Voltage band"]
    for name, vals in [("Baseline", (-38, 31, 20, 4, 36)), ("Option A", (9, 28, 22, 4, 36)),
                       ("Option B", (39, -42, 25, 3, 50))]:
        data.add_series(name, vals)
    gf = s.shapes.add_chart(XL_CHART_TYPE.BAR_CLUSTERED, In(LM), In(y2 + 0.42), In(w1), In(h2 - 0.42), data)
    gf.name = "Chart requirement margins"
    ch = gf.chart
    chart_frame(ch, legend=True, size=9)
    quiet_axes(ch, grid=True, vmin=-60, vmax=70, unit=20, cat_size=9)
    ch.category_axis.reverse_order = True
    ch.category_axis.tick_label_position = XL_TICK_LABEL_POSITION.LOW
    plot = ch.plots[0]
    plot.gap_width = 50
    plot.overlap = -5
    for ser, col in zip(plot.series, (S_BASE, S_A, S_B)):
        series_fill(ser, col)
        ser.invert_if_negative = False
    dl = data_labels(plot, None, size=8.5, bold=False)
    dl.number_format_is_linked = True
    for si, pi in ((0, 0), (2, 1)):
        lab = plot.series[si].points[pi].data_label
        lab.font.color.rgb = rgb(FAIL)
        lab.font.bold = True
        lab.font.size = Pt(9)
        lab.position = XL_LABEL_POSITION.OUTSIDE_END
    # heat map
    x2 = LM + w1 + 0.2
    w2 = 3.2
    pill(s, x2, y2, w2, "Baseline heat map · end", size=11)
    panel(s, x2, y2 + 0.44, w2, h2 - 0.44, fill=WHITE, line=GRID, name="Heat map panel")
    base = sample["designs"][0]
    frame = base["frames"][-1]
    temps, cells = frame["tempC"], base["cells"]
    tmin, tmax = frame["minC"], frame["maxC"]
    ncol, nrow = 13, 9
    pitch = 0.2
    gx = x2 + (w2 - ncol * pitch) / 2
    dcell = pitch * 0.84
    gy = y2 + 0.56
    for idx, (c, r) in enumerate(cells):
        cxx = gx + c * pitch + (pitch - dcell) / 2
        cyy = gy + r * pitch + (pitch - dcell) / 2
        hot = idx == 58
        box(s, cxx, cyy, dcell, dcell, fill=ramp((temps[idx] - tmin) / (tmax - tmin)), line=NAVY if hot else None,
            line_w=1.75, shape=MSO_SHAPE.OVAL, name=f"Cell C{idx + 1:03d} {temps[idx]:.1f} °C")
    ly = gy + nrow * pitch + 0.08
    lw = ncol * pitch
    leg = box(s, gx, ly, lw, 0.09, fill=T_BLUE, radius=0.045, name="Heat map legend")
    gradient(leg, [(0, T_BLUE), (0.34, T_GREEN), (0.68, T_AMBER), (1, T_RED)])
    text(s, gx, ly + 0.11, 1.0, 0.2, [P(R(f"{tmin:.1f} °C", size=8.5, color=MUTED))], name="Legend min")
    text(s, gx + lw - 1.0, ly + 0.11, 1.0, 0.2, [P(R(f"{tmax:.1f} °C", size=8.5, color=MUTED), align="r")],
         name="Legend max")
    text(s, x2 + 0.1, ly + 0.32, w2 - 0.2, y2 + h2 - ly - 0.36,
         [P(B("C059 (outlined) 43.48 °C;", size=9), R(" centre cells run hottest", size=9), align="c")],
         name="Heat map caption")
    # corrections
    x3 = x2 + w2 + 0.2
    w3 = RM - x3
    pill(s, x3, y2, w3, "What the twin corrected", size=11)
    items = [[B("Temperature → charge time."), R(" The proposal's maths put the Baseline at 59.6 °C. With the BMS "
                                                 "derating near 45 °C the cells peak at 43.96 °C and the charge "
                                                 "stretches to 124.5 min.")],
             [B("Cost 0.90× → 1.02×."), R(" The itemised BOM prices Option B at 1.02× the Baseline: 195 cells and a "
                                          "12.91 L enclosure instead of 5.65 L.")]]
    yy = callout_list(s, x3, y2 + 0.5, w3, items, size=9.5, d=0.25, gap=0.12, name="Correction")
    stress = [B("Stress test: ", color=WARN), R("if Option A's fan fails 15 min in, the charge takes 120.2 min, so fan "
                                                "reliability becomes a requirement.")]
    hs, _ = text_height([P(*stress)], {**BODY, "size": 9.5}, w3 - 0.24)
    sy = TAKE_Y - 0.1 - hs - 0.16
    text(s, x3, sy, w3, hs + 0.16, [P(*stress)], {"size": 9.5}, fill="FFF4DC", line="F0C36D", radius=0.05,
         anchor="m", inset=(0.12, 0.04, 0.12, 0.04), name="Stress line")
    if yy > sy + 0.02:
        WARNINGS.append(f"slide {Ctx.slide_no:02d} corrections overlap the stress line ({yy:.2f} > {sy:.2f})")
    takeaway(s, [R("Only Option A passes all five limits: "),
                 R("34% faster charging than the Baseline for +0.48 kg and +3.7% cost.", color=BLUE_D)])


ROBUST = DECK.parent / "docs" / "robustness" / "results_robustness.json"


def robustness_facts() -> dict:
    """Numbers for the robustness slides, read from scripts/robustness_study.py output (never typed by hand)."""
    o = json.loads(ROBUST.read_text())
    ds = o["designs"]
    per_p = ds["baseline"]["design"]["usableWh"] / 9          # nominal-window Wh per parallel string, 13S
    need_p = math.ceil(1800 / (per_p * o["eol"]["capacityFactor"]))
    return dict(o=o, ds=ds, per_p=per_p, need_p=need_p, extra_cells=(need_p - 9) * 13,
                extra_kg=(need_p - 9) * 13 * 0.0695)


def slide_robustness(d: Deck) -> None:
    f = robustness_facts()
    o, ds = f["o"], f["ds"]
    v = o["variationPct"]
    s = d.content("Robustness: cell variation, end of life and interface checks", tab="RESULTS & VALIDATION",
                  notes=f"Same solver, same scenario. {o['seeds']} seeded runs per design with ±{v:g}% cell resistance "
                        "and capacity; one end-of-life run per design at 80% capacity and 1.5× resistance; the new "
                        "preflight interface checks. Script: scripts/robustness_study.py.")
    keys = ["baseline", "option-a", "option-b"]
    names = {"baseline": "Baseline", "option-a": "Option A", "option-b": "Option B"}
    # left: variation table
    lw = 6.3
    pill(s, LM, TOP, lw, f"Cell-to-cell variation · ±{v:g}% R and capacity · {o['seeds']} seeds each", size=11)
    hdr = ["Design", "Peak °C p95", "Spread °C p95", "Charge min p50 / p95", "Probe gap °C p95", "Pass rate"]
    rows = [hdr]
    for k in keys:
        var = ds[k]["variation"]
        rows.append([[B(names[k])], f"{var['peakC']['p95']:.2f}", f"{var['spreadC']['p95']:.2f}",
                     f"{var['chargeMin']['median']:.1f} / {var['chargeMin']['p95']:.1f}",
                     f"{var['probeGapC']['p95']:.2f}", f"{var['passRate']:.0%}"])
    styles = {(j, 5): dict(**BOLD, color=PASS if ds[k]["variation"]["passRate"] == 1 else FAIL)
              for j, k in enumerate(keys, start=1)}
    widths = [1.15, 0.95, 1.05, 1.45, 1.0, 0]
    widths[-1] = lw - sum(widths[:-1])
    xs, ys = table(s, LM, TOP + 0.44, widths, [0.42, 0.34, 0.34, 0.34], rows, size=9.5, styles=styles,
                   first_col=True, align=["l"] + ["c"] * 5, name="Variation table")
    note_y = ys[-1] + 0.06
    text(s, LM, note_y, lw, 0.42,
         [P(R("Pass = completes, charge ≤ 90 min, hottest cell ≤ 45 °C (binding limit). Baseline fails on charge "
              "time in every run; Option B's runs pass but the design fails the 15 kg mass limit.", size=8.5,
              color=MUTED))], name="Variation note")
    # left bottom: charge-time chart
    cy = note_y + 0.5
    ch_h = TAKE_Y - 0.1 - cy
    pill(s, LM, cy, lw, "Charge time: new · ±5% worst 5% · end of life (limit 90 min)", size=11)
    data = CategoryChartData(number_format='0.0')
    data.categories = [names[k] for k in keys]
    data.add_series("New cells", [ds[k]["nominal"]["chargeMin"] for k in keys])
    data.add_series(f"±{v:g}% p95", [ds[k]["variation"]["chargeMin"]["p95"] for k in keys])
    data.add_series("End of life", [ds[k]["endOfLife"]["chargeMin"] for k in keys])
    gf = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, In(LM), In(cy + 0.42), In(lw), In(ch_h - 0.42), data)
    gf.name = "Chart charge time robustness"
    ch = gf.chart
    chart_frame(ch, legend=True, size=9)
    quiet_axes(ch, grid=True, vmin=0, vmax=140, unit=30, cat_size=9.5)
    plot = ch.plots[0]
    plot.gap_width = 60
    plot.overlap = -5
    for ser, col in zip(plot.series, (BLUE_D, ORANGE, "8A9AA0")):
        series_fill(ser, col)
    data_labels(plot, '0', size=8.5, bold=False)
    # right: end of life + interface findings
    rx = LM + lw + 0.25
    rw = RM - rx
    pill(s, rx, TOP, rw, "End of life · 80% capacity · 1.5× resistance", size=11)
    rows = [["Design", "Peak °C", "Charge min", "Usable Wh", "≥ 1,800 Wh"]]
    for k in keys:
        e = ds[k]["endOfLife"]
        rows.append([[B(names[k])], f"{e['peakC']:.2f}", f"{e['chargeMin']:.1f}", f"{e['usableWh']:,.0f}",
                     "yes" if e["energyOk"] else "no"])
    styles = {(j, 4): dict(**BOLD, color=PASS if ds[k]["endOfLife"]["energyOk"] else FAIL)
              for j, k in enumerate(keys, start=1)}
    widths = [1.2, 0.9, 1.05, 1.05, 0]
    widths[-1] = rw - sum(widths[:-1])
    _, ys2 = table(s, rx, TOP + 0.44, widths, [0.36, 0.33, 0.33, 0.33], rows, size=9.5, styles=styles,
                   first_col=True, align=["l"] + ["c"] * 4, name="End of life table")
    fy = ys2[-1] + 0.18
    pill(s, rx, fy, rw, "What the platform flagged", size=11)
    gap_a = ds["option-a"]["variation"]["probeGapC"]["p95"]
    items = [[B("Limits disagree."), R(" The project allows 55 °C but the cells' charge limit is 45 °C; the "
                                       "controller enforces 45 °C, so 45 °C is the real limit.")],
             [B("Probes miss the hot spot."), R(f" 2 probes cover 2 of 13 series groups; the hottest cell runs up "
                                                f"to {gap_a:.1f} °C above the hottest probe (Option A, p95).")],
             [B("End-of-life energy."), R(f" No design keeps 1,800 Wh at 80% capacity. For the 13S NMC designs that needs "
                                          f"{f['need_p']}P instead of 9P: +{f['extra_cells']} cells, "
                                          f"≈ +{f['extra_kg']:.1f} kg of cells.")]]
    yy = callout_list(s, rx, fy + 0.48, rw, items, size=9.5, d=0.25, gap=0.1, name="Robustness finding")
    if yy > TAKE_Y - 0.08:
        WARNINGS.append(f"slide {Ctx.slide_no:02d} robustness findings overrun the takeaway ({yy:.2f})")
    a = ds["option-a"]["variation"]
    takeaway(s, [R("Option A stays the pick: "),
                 R(f"{a['passRate']:.0%} of ±{v:g}% runs pass, worst charge {a['chargeMin']['max']:.1f} min. ",
                   color=BLUE_D),
                 R(f"Next design change: {f['need_p']}P for end-of-life energy.")])


def slide_edge(d: Deck) -> None:
    s = d.content("Competitive edge: where VoltTwin fits", tab="EDGE & FEASIBILITY",
                  notes="VoltTwin sits between a spreadsheet and commercial multiphysics: fast and free like the first, "
                        "coupled like the second, auditable by design. We are behind on electrochemical fidelity and "
                        "hardware calibration, and say so.")
    wl = 4.85
    pill(s, LM, TOP, wl, "How the options compare (1–5)", size=11)
    tag(s, LM, TOP + 0.46, "TEAM ASSESSMENT · TO CONFIRM")
    data = CategoryChartData()
    data.categories = ["Speed to answer", "Electro-thermal-BMS coupling", "Per-cell detail", "Traceability",
                       "Low cost of access", "Easy to learn"]
    tools = [("Spreadsheet + datasheet", (5, 1, 1, 1, 5, 5), "9AA9B8", 1.25),
             ("Commercial multiphysics", (2, 5, 5, 3, 1, 2), "5B6F94", 1.25),
             ("PyBaMM", (3, 3, 2, 2, 5, 2), ORANGE, 1.5),
             ("VoltTwin Studio", (5, 4, 4, 5, 5, 4), BLUE, 2.75)]
    for name, vals, _, _ in tools:
        data.add_series(name, vals)
    gf = s.shapes.add_chart(XL_CHART_TYPE.RADAR_MARKERS, In(LM), In(TOP + 0.74), In(wl), In(TAKE_Y - 0.5 - TOP - 0.74),
                            data)
    gf.name = "Chart radar comparison"
    ch = gf.chart
    chart_frame(ch, legend=True, size=9)
    va = ch.value_axis
    va.minimum_scale, va.maximum_scale, va.major_unit = 0, 5, 1
    va.has_major_gridlines = True
    va.major_gridlines.format.line.color.rgb = rgb("C7DFF3")
    va.tick_label_position = XL_TICK_LABEL_POSITION.NONE
    va.format.line.fill.background()
    ch.category_axis.tick_labels.font.size = Pt(9)
    ch.category_axis.tick_labels.font.color.rgb = rgb(NAVY)
    ch.category_axis.format.line.color.rgb = rgb("C7DFF3")
    plot = ch.plots[0]
    plot.vary_by_categories = False
    for ser, (_, _, col, width) in zip(plot.series, tools):
        ser.format.line.color.rgb = rgb(col)
        ser.format.line.width = Pt(width)
        ser.smooth = False
        ser.marker.style = XL_MARKER_STYLE.CIRCLE
        ser.marker.size = 5
        ser.marker.format.fill.solid()
        ser.marker.format.fill.fore_color.rgb = rgb(col)
        ser.marker.format.line.color.rgb = rgb(col)
    text(s, LM, TAKE_Y - 0.44, wl, 0.32, [P(R("Scores are our reading of public documentation, not measurements.",
                                              size=8.5, color=MUTED), align="c")], name="Radar footnote")
    divider(s, LM + wl + 0.12, TOP + 0.1, TAKE_Y - 0.15)
    xm = LM + wl + 0.25
    wm = RM - xm
    pill(s, xm, TOP, wm, "Capability matrix", size=11)
    heads = ["Capability", "Spreadsheet", "Commercial multiphysics", "PyBaMM", "VoltTwin Studio"]
    caps = [("Per-cell current and temperature across a module", (0, 1, 0.5, 1)),
            ("BMS derating and CC–CV inside the simulation", (0, 1, 0.5, 1)),
            ("3D layout edits rebuild the thermal network", (0, 0.5, 0, 1)),
            ("Requirement check that keeps failed designs visible", (0.5, 0.5, 0, 1)),
            ("Run ID, hashes and source ledger in exports", (0, 0.5, 0, 1)),
            ("Runs locally with no paid licence", (1, 0, 1, 1)),
            ("Electrochemical cell fidelity", (0, 1, 1, 0.5)),
            ("Calibrated against hardware", (0, 1, 0.5, 0))]
    rows = [heads] + [[c, "", "", "", ""] for c, _ in caps]
    cap_w = 3.55
    cwid = (wm - cap_w) / 4
    fills = {(j, 4): "E3F1FD" for j in range(1, 9)}
    xs, ys = table(s, xm, TOP + 0.46, [cap_w] + [cwid] * 4, [0.44] + [0.39] * 8, rows, size=9.5, first_col=True,
                   fills=fills, name="Capability matrix", head_size=9.5)
    colour = {1: GREEN, 0.5: YELLOW, 0: RED}
    for j, (_, lv) in enumerate(caps, start=1):
        for i, level in enumerate(lv):
            dot(s, (xs[i + 1] + xs[i + 2]) / 2, (ys[j] + ys[j + 1]) / 2, colour[level], d=0.2)
    ly = ys[-1] + 0.12
    lx = xm
    for col, lab in ((GREEN, "built in"), (YELLOW, "partial or add-on"), (RED, "not available")):
        dot(s, lx + 0.1, ly + 0.12, col, d=0.17)
        st = dict(font="Poppins Medium", size=9, color=NAVY)
        w = FONTS.width(lab, st) / 72 + 0.12
        text(s, lx + 0.24, ly, w, 0.24, [P(R(lab, **st))], anchor="m", name=f"Legend {lab}", chk=False)
        lx += 0.24 + w + 0.3
    ny = ly + 0.34
    panel(s, xm, ny, wm, TAKE_Y - 0.1 - ny, name="Behind panel")
    text(s, xm + 0.12, ny + 0.06, wm - 0.24, TAKE_Y - 0.22 - ny,
         [bl(B("Where we are behind:"), R(" electrochemistry is a PyBaMM reference cell, not every cell in the module;"
                                         " no bench calibration yet."), bullet="▶", after=2),
          bl(B("PyBaMM partial:"), R(" module runs need the liionpack add-on; CC–CV steps but no BMS logic."),
             bullet="▶")], {"size": 9}, name="Behind notes")
    takeaway(s, [R("Fast and free like a spreadsheet, coupled like multiphysics, auditable by design; "),
                 R("behind on electrochemical fidelity and calibration, and we say so.", color=BLUE_D)])


def slide_feasibility(d: Deck) -> None:
    s = d.content("Feasibility, risk matrix and scalability", tab="EDGE & FEASIBILITY",
                  notes="Every known limitation with impact, likelihood, mitigation and status (scores are a team "
                        "assessment to confirm). Runs locally today; one design file covers cell, module and system.")
    pill(s, LM, TOP, 4.2, "Risk and probability matrix", size=11)
    tag(s, LM + 4.35, TOP + 0.06, "SCORES: TEAM ASSESSMENT · TO CONFIRM")
    risks = [("R1", "Convection h uncalibrated (7 / 35 W/m²K)", 3, 3,
              "Editable h; ambient × C-rate sweep; bench calibration next", "PARTIAL"),
             ("R2", "Resistance fixed over temperature and SOC", 2, 3, "Measured resistance map on the bench",
              "FUTURE"),
             ("R3", "Fan failure in Option A", 3, 2, "Scheduled fan-failure scenario: 120.2 min charge", "IMPLEMENTED"),
             ("R4", "Cell-to-cell variation", 2, 2, "Seeded ±4% resistance and capacity spread", "IMPLEMENTED"),
             ("R5", "Airflow direction assumed", 2, 2, "Editable flow axis", "IMPLEMENTED"),
             ("R6", "Estimates mistaken for validated results", 3, 1,
              'Validation panel, source categories, "uncalibrated" labels', "IMPLEMENTED"),
             ("R7", "No ageing model", 1, 2, "Temperature-exposure index today; SOH from cycling data later",
              "FUTURE")]
    rows = [["ID", "Risk description", "Impact", "Likelihood", "Score", "Level", "Mitigation", "Status"]]
    fills, styles = {}, {}
    st_col = {"PARTIAL": (WARN, "FFF4DC"), "FUTURE": (MUTED, "EEF2F7"), "IMPLEMENTED": (PASS, "E2F3DF")}
    for j, (rid, dsc, imp, lik, mit, stt) in enumerate(risks, start=1):
        sc = imp * lik
        rows.append([rid, dsc, str(imp), str(lik), str(sc), "", mit, stt])
        fills[(j, 5)] = RED if sc >= 6 else YELLOW if sc >= 3 else GREEN
        fg, bg = st_col[stt]
        styles[(j, 7)] = dict(**BOLD, color=fg, size=8.5)
        fills[(j, 7)] = bg
    widths = [0.45, 3.55, 0.72, 0.92, 0.62, 0.6, 0, 1.25]
    widths[6] = CW - sum(widths)
    xs, ys = table(s, LM, TOP + 0.46, widths, [0.3] + [0.3] * 7, rows, size=9, first_col=True,
                   align=["c", "l", "c", "c", "c", "c", "l", "c"], fills=fills, styles=styles, name="Risk table")
    y2 = ys[-1] + 0.16
    h2 = TAKE_Y - 0.1 - y2
    # risk map
    mw = 3.75
    pill(s, LM, y2, mw, "Risk map", size=11)
    gx, gy = LM + 0.55, y2 + 0.5
    gs = min((mw - 0.7) / 3, (h2 - 0.86) / 3)
    for li in range(3):          # likelihood 1..3 → x
        for ii in range(3):      # impact 1..3 → y (3 on top)
            sc = (li + 1) * (3 - ii)
            col = "F28B82" if sc >= 6 else "FCE38A" if sc >= 3 else "B7E1A1"
            box(s, gx + li * gs, gy + ii * gs, gs, gs, fill=col, line=WHITE, line_w=1.5, name=f"Risk cell L{li + 1} I{3 - ii}")
    placed: dict[tuple[int, int], int] = {}
    for rid, _, imp, lik, _, _ in risks:
        k = placed.get((imp, lik), 0)
        placed[(imp, lik)] = k + 1
        cx = gx + (lik - 1) * gs + 0.24 + (k % 3) * 0.3
        cy = gy + (3 - imp) * gs + 0.24 + (k // 3) * 0.3
        text(s, cx - 0.14, cy - 0.14, 0.28, 0.28, [P(B(rid, size=8, color=NAVY), align="c")], fill=WHITE, line=NAVY,
             shape=MSO_SHAPE.OVAL, anchor="m", name=f"Risk marker {rid}", chk=False)
    text(s, LM, gy, 0.3, 3 * gs, [P(B("IMPACT", size=8.5, color=BLUE_D), align="c")], anchor="m", name="Impact axis",
         chk=False).rotation = 270
    text(s, gx, gy + 3 * gs + 0.02, 3 * gs, 0.24, [P(B("LIKELIHOOD →", size=8.5, color=BLUE_D), align="c")],
         name="Likelihood axis", chk=False)
    # KPIs
    kx = LM + mw + 0.2
    kw = 4.5
    pill(s, kx, y2, kw, "Runs on one machine today", size=11)
    kpis = [("≤ 0.36 s", "one full CC–CV charge solve"), ("512 cells", "study ceiling; ours use 117 and 195"),
            ("0", "paid licences in the stack"), ("2 datasheets", "50E and IFR26650-33A, every field sourced")]
    tw = (kw - 0.12) / 2
    th = (h2 - 0.46 - 0.12) / 2
    for i, (num, lab) in enumerate(kpis):
        x = kx + (i % 2) * (tw + 0.12)
        y = y2 + 0.46 + (i // 2) * (th + 0.12)
        panel(s, x, y, tw, th, fill=WHITE, line=GRID, name=f"KPI {num}")
        text(s, x + 0.06, y + 0.04, tw - 0.12, th - 0.08, [P(B(num, size=17, color=BLUE), align="c"),
                                                            P(R(lab, size=8.5), align="c")], anchor="m",
             name=f"KPI {num}")
    # scale ladder
    lx = kx + kw + 0.2
    lw = RM - lx
    pill(s, lx, y2, lw, "One file, three scales", size=11)
    steps = [("SYSTEM", "layers", "Scooter pack, solar stack and solar rack templates"),
             ("MODULE", "boxes", "Per-cell twin, 117–195 cells"),
             ("CELL", "battery-charging", "Datasheet ledger plus a PyBaMM reference")]
    sh_ = (h2 - 0.46 - 2 * 0.16) / 3
    yy = y2 + 0.46
    prev = None
    for lab, ic, dsc in steps:
        b = panel(s, lx, yy, lw, sh_, fill=PANEL, line=GRID, name=f"Scale {lab}")
        icon_circle(s, ic, lx + 0.3, yy + sh_ / 2, d=0.4)
        text(s, lx + 0.58, yy + 0.02, lw - 0.62, sh_ - 0.04, [P(B(lab, size=9.5, color=BLUE_D)), P(R(dsc, size=8.5))],
             anchor="m", name=f"Scale text {lab}")
        if prev is not None:
            link(s, b, 0, prev, 2, color=BLUE, width=1.25, name="Scale arrow")
        prev = b
        yy += sh_ + 0.16
    takeaway(s, [R("Safety first: ", color=RED), R("software only so far. The first physical test will be a supervised, "
                                                   "instrumented low-energy module inside the maker's envelope, "
                                                   "with a qualified review.")], size=10.5)


def slide_impact(d: Deck) -> None:
    s = d.content("Impact, recommendation and roadmap", tab="IMPACT & ROADMAP",
                  notes="Option A passes every limit; its two risks are fan reliability and cell spread along the "
                        "airflow. V-model for how we build and test; roadmap phases in order, durations to confirm.")
    h1 = 2.3
    rw = 4.95
    box(s, LM + 0.05, TOP + 0.05, rw, h1, fill=PILL_SH, radius=0.06, name="Recommendation shadow")
    panel(s, LM, TOP, rw, h1, fill=BLUE, name="Recommendation card")
    text(s, LM + 0.18, TOP + 0.1, rw - 0.36, 0.26, [P(B("RECOMMENDATION", size=10, color="BFE2FF", spc=1.0))],
         name="Recommendation label")
    text(s, LM + 0.18, TOP + 0.36, rw - 0.36, 0.34, [P(B("Option A · 13S9P Samsung 50E · forced air", size=13.5,
                                                         color=WHITE))], name="Recommendation title")
    text(s, LM + 0.18, TOP + 0.76, rw - 0.36, h1 - 0.82,
         [bl(B("Passes all 5 limits at 35 °C:", color=WHITE), R(" 82.0 min, 43.09 °C, 10.87 kg, 1,873 Wh, 47.2 V",
                                                                 color=WHITE), bcolor=WHITE, after=3),
          bl(B("Risk 1, fan reliability:", color=WHITE), R(" a failed fan stretches the charge to 120.2 min",
                                                            color=WHITE), bcolor=WHITE, after=3),
          bl(B("Risk 2, spread:", color=WHITE), R(" 6.15 °C between cells along the airflow", color=WHITE),
             bcolor=WHITE, after=3),
          bl(B("Next:", color=WHITE), R(" bench-test a low-energy module and calibrate the twin", color=WHITE),
             bcolor=WHITE)], {"size": 9.5}, name="Recommendation text")
    cx = LM + rw + 0.25
    cw = 3.1
    pill(s, cx, TOP, cw, "Charge time (min)", size=11)
    data = CategoryChartData()
    data.categories = ["Baseline", "Option A", "Option B"]
    data.add_series("Charge time", (124.5, 82.0, 55.0))
    gf = s.shapes.add_chart(XL_CHART_TYPE.BAR_CLUSTERED, In(cx), In(TOP + 0.4), In(cw), In(h1 - 0.72), data)
    gf.name = "Chart charge time"
    ch = gf.chart
    chart_frame(ch)
    quiet_axes(ch, grid=False, vmin=0, vmax=165)
    ch.category_axis.reverse_order = True
    plot = ch.plots[0]
    plot.gap_width = 40
    plot.vary_by_categories = False
    series_fill(plot.series[0], S_A)
    point_fill(plot.series[0].points[0], S_BASE)
    point_fill(plot.series[0].points[2], S_B)
    data_labels(plot, "0.0")
    text(s, cx, TOP + h1 - 0.3, cw, 0.28, [P(R("Limit ≤ 90 min · Option B fails on mass", size=8.5, color=MUTED),
                                             align="c")], name="Charge time note")
    ix = cx + cw + 0.25
    iw = RM - ix
    pill(s, ix, TOP, iw, "Impact", size=11)
    vals = [("triangle-alert", "Fewer surprises on the bench", "2 of 3 candidate modules fail a limit in simulation, "
                                                               "before hardware"),
            ("gauge", "A cheap fix, quantified", "−34% charge time for +0.48 kg (+4.6%) and +3.7% cost units"),
            ("layers", "One tool, several products", "two-wheeler and solar profiles share one design file")]
    ry = TOP + 0.46
    rh = (h1 - 0.46) / 3
    for ic, t, dsc in vals:
        icon_circle(s, ic, ix + 0.25, ry + rh / 2, d=0.44)
        text(s, ix + 0.56, ry, iw - 0.58, rh, [P(B(t, size=10, color=BLUE_D)), P(R(dsc, size=9))], anchor="m",
             name=f"Impact {t}")
        ry += rh
    # V-model
    y2 = TOP + h1 + 0.2
    h2 = TAKE_Y - 0.1 - y2
    vw = 6.55
    pill(s, LM, y2, vw, "V-model: how we build and test", size=11)
    panel(s, LM, y2 + 0.44, vw, h2 - 0.44, fill="F4FAFE", line=GRID, name="V-model panel")
    left = ["Brief → requirements PS-01…PS-12", "Model specification", "Architecture", "Components: solver, UI"]
    right = ["Acceptance: bench test (next)", "Benchmarks: analytical, energy", "Integration: API job lifecycle",
             "Unit tests: 69 pytest + 12 JS"]
    bw, bh = 2.3, 0.4
    step = 0.3
    vy0 = y2 + 0.56
    vgap = (h2 - 0.56 - 0.1 - 5 * bh) / 4
    for k in range(4):
        y = vy0 + k * (bh + vgap)
        lx = LM + 0.12 + k * step
        rx = LM + vw - 0.12 - bw - k * step
        lb = text(s, lx, y, bw, bh, [P(B(left[k], size=8.5, color=WHITE), align="c")], fill=SKY,
                  shape=MSO_SHAPE.PARALLELOGRAM, anchor="m", inset=(0.14, 0, 0.14, 0), name=f"V left {k + 1}")
        rb = text(s, rx, y, bw, bh, [P(B(right[k], size=8.5, color=WHITE), align="c")],
                  fill=SKY if k else ORANGE, shape=MSO_SHAPE.PARALLELOGRAM, anchor="m", inset=(0.14, 0, 0.14, 0),
                  name=f"V right {k + 1}")
        rb._element.spPr.find(qn("a:xfrm")).set("flipH", "1")
        link(s, lb, 3, rb, 1, color=BLUE_D, width=1.0, dash=True, name="Verification link")
    y = vy0 + 4 * (bh + vgap)
    text(s, LM + (vw - 2.4) / 2, y, 2.4, bh, [P(B("INTEGRATED TWIN", size=9.5, color=WHITE), align="c")], fill=BLUE,
         shape=MSO_SHAPE.FLOWCHART_MERGE if False else MSO_SHAPE.RECTANGLE, anchor="m", name="V base")
    # roadmap
    gx = LM + vw + 0.25
    gw = RM - gx
    pill(s, gx, y2, gw - 2.0, "Roadmap", size=11)
    tag(s, gx + gw - 1.9, y2 + 0.06, "DURATIONS TO CONFIRM")
    cols = ["DONE", "NEXT", "THEN", "LATER"]
    lab_w = 2.25
    cwid = (gw - lab_w) / 4
    phases = [("Per-cell twin, comparison, traceability", 0, 1, BLUE),
              ("Bench calibration: low-energy module", 1, 2, SKY),
              ("Deeper physics: R(T, SOC), entropic heat, busbars, ageing", 1, 3, SKY),
              ("Hosted team workspace, cell library, CAD export", 2, 4, SKY),
              ("Pilot with one two-wheeler or solar-storage team", 3, 4, ORANGE)]
    ty = y2 + 0.46
    rh = 0.32
    rows = [["Pillar"] + cols] + [[p[0]] + [""] * 4 for p in phases]
    xs, ys = table(s, gx, ty, [lab_w] + [cwid] * 4, [0.3] + [0.4] * 5, rows, size=8.5, first_col=True,
                   align=["l", "c", "c", "c", "c"], name="Roadmap table", head_size=9)
    for j, (_, a, b, col) in enumerate(phases, start=1):
        x0 = xs[1 + a] + 0.06
        x1 = xs[1 + b] - 0.06
        yc = (ys[j] + ys[j + 1]) / 2
        box(s, x0, yc - 0.1, x1 - x0, 0.2, fill=col, radius=0.05, name=f"Roadmap bar {j}")
    by_ = ys[-1] + 0.1
    text(s, gx, by_, gw, TAKE_Y - 0.1 - by_,
         [P(B("Business model "), R("(TO CONFIRM): a free, open core for students and labs, then a paid hosted "
                                    "workspace for teams.", color=TAG_FG))], {"size": 9}, name="Business line")
    _ = rh
    takeaway(s, [R("Recommendation: take Option A to hardware, "),
                 R("and calibrate the twin against the bench on the way.", color=BLUE_D)])


def annex_inputs(d: Deck) -> None:
    s = d.content("Annexure A · Inputs, sources, assumptions and model scope",
                  notes="Every input with its source; what the model covers and what it does not; safety position.")
    wl = 7.9
    pill(s, LM, TOP, wl, "Inputs and their sources", size=11)
    rows = [["Input", "Value", "Source"],
            ["Samsung INR21700-50E", "4.9 Ah, 3.63 V, 69.5 g, 2.5–4.2 V, 4.9 A max charge",
             "Samsung SDI spec v1.0, 21 Oct 2021"],
            ["PLB IFR26650-33A", "3.30 Ah typical, 3.2 V, 88 g, 2.0–3.65 V", "Supplier datasheet"],
            ["Effective DC resistance", "25 mΩ (50E), 18 mΩ (LFP)", "Assumption"],
            ["Convection h", "7 W/m²K passive, 35 W/m²K forced", "Assumption, uncalibrated"],
            ["Charge window", "0–45 °C, both cells", "Datasheets"],
            ["Cost units", "1 CU = one 50E cell; LFP cell 0.55 CU; enclosure 5 CU/kg; BMS 3.5 CU + 0.12 CU per probe; "
                           "fan 5 CU", "Budget assumptions, 5 Dec 2026"]]
    table(s, LM, TOP + 0.46, [1.95, 3.75, wl - 5.7], [0.32, 0.46, 0.34, 0.34, 0.34, 0.34, 0.6], rows, size=9.5,
          first_col=True, name="Inputs table", plan_bottom=4.6)
    sy = 4.78
    pill(s, LM, sy, wl, "Safety position", size=11)
    panel(s, LM, sy + 0.44, wl, BOT - sy - 0.44, fill=PEACH, line=PEACH_LINE, name="Safety panel")
    text(s, LM + 0.14, sy + 0.52, wl - 0.28, BOT - sy - 0.6,
         [bl(B("No hardware tested yet;"), R(" every result is a model prediction."), bullet="▶", after=3),
          bl(B("Thermal-runaway onset"), R(" is never used as an operating limit."), bullet="▶", after=3),
          bl(B("Physical tests"), R(" will be supervised and instrumented, on a low-energy module inside the maker's "
                                     "envelope, with a rated charger and a qualified review."), bullet="▶")],
         {"size": 10}, name="Safety list")
    xr = LM + wl + 0.25
    wr = RM - xr
    h1 = 3.05
    pill(s, xr, TOP, wr, "Modelled", size=11, fill=PASS)
    panel(s, xr, TOP + 0.44, wr, h1 - 0.44, name="Modelled panel")
    text(s, xr + 0.12, TOP + 0.52, wr - 0.24, h1 - 0.6,
         [bl(R(t), bcolor=PASS, after=1.5) for t in (
             "Per-cell current and voltage", "Per-cell temperature: passive, forced air, cold plate, liquid or fixed",
             "BMS CC–CV with warn, derate and cutoff", "Mass, size and cost BOM", "Requirement checks",
             "Cell-to-cell variation", "PyBaMM reference cell")], {"size": 10}, name="Modelled list")
    y2 = TOP + h1 + 0.18
    pill(s, xr, y2, wr, "Not modelled (yet)", size=11, fill=FAIL)
    panel(s, xr, y2 + 0.44, wr, BOT - y2 - 0.44, fill="FDF0EE", name="Not modelled panel")
    text(s, xr + 0.12, y2 + 0.52, wr - 0.24, BOT - y2 - 0.6,
         [bl(R(t), bcolor=FAIL, after=1.5) for t in (
             "Ageing (exposure index only)", "Entropic heat", "Busbar and interconnect resistance",
             "Temperature-dependent resistance", "CFD airflow", "Bench calibration")], {"size": 10},
         name="Not modelled list")


def annex_checks(d: Deck) -> None:
    s = d.content("Annexure B · Hand checks and reference studies",
                  notes="Heat vs C-rate from the I-squared-R law, the Round-1 poster arithmetic kept as a hand check, "
                        "the PyBaMM single-cell reference study and the hashed report evidence.")
    w1 = 4.25
    pill(s, LM, TOP, w1, "Heat grows with current squared", size=11)
    data = CategoryChartData()
    data.categories = ["0.5C", "1C", "1.5C", "2C"]
    data.add_series("Heat (W)", (17.6, 70.2, 158.0, 280.9))
    gf = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, In(LM), In(TOP + 0.46), In(w1), In(3.0), data)
    gf.name = "Chart heat vs C-rate"
    ch = gf.chart
    chart_frame(ch)
    quiet_axes(ch, grid=False, vmin=0, vmax=330)
    plot = ch.plots[0]
    plot.gap_width = 55
    plot.vary_by_categories = False
    series_fill(plot.series[0], BLUE)
    for i in (2, 3):
        point_fill(plot.series[0].points[i], RED)
    data_labels(plot, '0.0" W"')
    text(s, LM, TOP + 3.52, w1, 0.62,
         [bl(R("117 cells × I² × 25 mΩ: twice the current, four times the heat")),
          bl(R("Red: above the 50E's 4.9 A (1C) charge limit", color=FAIL), bcolor=FAIL)], {"size": 9},
         name="Heat chart caption")
    hy = TOP + 4.25
    pill(s, LM, hy, w1, "Round-1 arithmetic, kept as a hand check", size=10.5)
    rows = [["Quantity", "Value"], ["Module heat at 1C (N·I²·R)", "70.23 W"], ["Steady state, passive", "59.58 °C"],
            ["Steady state, forced air", "43.43 °C"], ["Transient twin, Baseline peak", "43.96 °C"]]
    table(s, LM, hy + 0.44, [w1 - 1.15, 1.15], [0.28] * 5, rows, size=9, first_col=True, align=["l", "r"],
          name="Hand check table", styles={(j, 1): dict(**BOLD) for j in range(1, 5)}, plan_bottom=BOT)
    mx = LM + w1 + 0.25
    mw = 3.9
    pill(s, mx, TOP, mw, "PyBaMM reference study", size=11)
    panel(s, mx, TOP + 0.44, mw, BOT - TOP - 0.44, name="PyBaMM panel")
    kp = [("36.67 °C", "peak cell temperature"), ("1.453 Wh", "energy in"), ("1.383 Wh", "energy out"),
          ("64", "samples")]
    kw = (mw - 0.36) / 2
    for i, (v, lab) in enumerate(kp):
        x = mx + 0.12 + (i % 2) * (kw + 0.12)
        y = TOP + 0.56 + (i // 2) * 0.84
        panel(s, x, y, kw, 0.74, fill=WHITE, line=GRID, name=f"PyBaMM KPI {lab}")
        text(s, x, y + 0.04, kw, 0.66, [P(B(v, size=15, color=BLUE), align="c"), P(R(lab, size=8.5), align="c")],
             anchor="m", name=f"PyBaMM value {lab}")
    kv = [("MODEL", "LG M50 cell (Chen2020 parameters), single-particle model plus lumped thermal"),
          ("CONDITIONS", "35 °C ambient, starting at 10% SOC"),
          ("PROTOCOL", "0.5C charge 600 s → rest 300 s → 0.5C discharge 600 s → rest 300 s"),
          ("WHY", "an independent electrochemical check on the single-cell behaviour the module twin assumes")]
    yy = TOP + 2.36
    for k, v in kv:
        subpill(s, mx + 0.12, yy, k, size=8.5, h=0.21)
        hgt, _ = text_height([P(R(v))], {**BODY, "size": 9.5}, mw - 0.3)
        text(s, mx + 0.12, yy + 0.25, mw - 0.24, hgt + 0.05, [P(R(v))], {"size": 9.5}, name=f"PyBaMM {k}")
        yy += hgt + 0.42
    if yy > BOT:
        WARNINGS.append(f"slide {Ctx.slide_no:02d} PyBaMM panel overflows ({yy:.2f})")
    rx = mx + mw + 0.25
    rw = RM - rx
    pill(s, rx, TOP, rw, "Report evidence: hashes and inputs", size=11)
    crop = (0, 0, 0, 0.42)
    f = Frame(s, SHOTS / "s4_report_hashes.png", rx, TOP + 0.46, rw, crop=crop, url="report", name="report hashes",
              alt="Report: recorded inputs with job 9ce9d3d6, design hash 8ad51177 and scenario hash 46497cde")
    yy = TOP + 0.46 + f.h + 0.12
    text(s, rx, yy, rw, BOT - yy,
         [bl(B("Job"), R(" 9ce9d3d6-2496-4aef-8099-4bbc7963a3c1", raw=True), bullet="▶", after=2),
          bl(B("Design hash"), R(" 8ad51177…745a36"), bullet="▶", after=2),
          bl(B("Scenario hash"), R(" 46497cde…77bbdc7"), bullet="▶", after=2),
          bl(R("The same hashes appear in the CSV, HTML report and validation JSON."), bullet="▶")], {"size": 9},
         name="Report notes")


def annex_traceability(d: Deck) -> None:
    s = d.content("Annexure C · From the brief to the prototype",
                  notes="Each of the brief's eight key points mapped to a feature and to evidence a judge can rerun; "
                        "then what changed between the Round-1 proposal and the prototype.")
    wl = 8.3
    pill(s, LM, TOP, wl, "Brief key points (p. 3) → feature → evidence", size=11)
    rows = [["#", "Brief key point", "VoltTwin feature", "Evidence", "Status"],
            ["1", "Select a manageable scope", "One 117/195-cell module; 512-cell ceiling; synthetic 1S2P fixture",
             "tests/domain/synthetic-1s2p.json (PS-02)", "Verified"],
            ["2", "Define application, requirements, conditions", "Two-wheeler and stationary profiles; editable limits",
             "packages/domain/editor.ts, docs/assumptions.md (PS-01)", "Verified"],
            ["3", "Cells, connections, cooling, sensing, protection, controls",
             "S×P, per-cell current and thermal nodes, BOM, cell-ID probes, BMS, fan load",
             "test_geometry_drives_thermal_compilation (PS-04)", "Verified"],
            ["4", "Datasheets, calculations, simulations", "Sourced cell ledger; 70.23 W hand check; transient network; "
                                                          "PyBaMM reference", "docs/models.md, catalogue.json (PS-10)",
             "Verified"],
            ["5", "Compare two options against a baseline", "Baseline, Option A, Option B under one scenario",
             "test_primary_identity_and_nominal_window (PS-08)", "Verified"],
            ["6", "Measure energy, temperature, charge time, mass, size, cost",
             "Usable energy, peak and spread, charge end, mass, dimensions, cost units",
             "Solver records, docs/validation.md (PS-09)", "Model only"],
            ["7", "Document assumptions, sources, safety, results, limits",
             "Per-field provenance, immutable runs, CSV/HTML/JSON exports", "docs/assumptions.md, tests/api (PS-10)",
             "Verified"],
            ["8", "Prototype and recommended next step", "Working local app; constraint-first recommendation; bench "
                                                        "test next", "README.md, docs/validation.md (PS-11, PS-12)",
             "Verified"]]
    styles, fills = {}, {}
    for j in range(1, len(rows)):
        ok = rows[j][4] == "Verified"
        styles[(j, 4)] = dict(**BOLD, color=PASS if ok else WARN)
        fills[(j, 4)] = "E2F3DF" if ok else "FFF4DC"
        styles[(j, 3)] = dict(color=MUTED, size=8.5)
    table(s, LM, TOP + 0.46, [0.32, 2.05, 2.6, 2.33, wl - 7.3], [0.3, 0.56, 0.56, 0.56, 0.56, 0.42, 0.56, 0.56, 0.56],
          rows, size=9, styles=styles, fills=fills, first_col=True, align=["c", "l", "l", "l", "c"],
          name="Brief to evidence matrix", plan_bottom=BOT)
    xr = LM + wl + 0.25
    wr = RM - xr
    pill(s, xr, TOP, wr, "Round-1 proposal vs prototype", size=11)
    rows2 = [["Area", "Round-1 proposal", "Prototype"],
             ["Frontend", "Next.js, Tailwind, React Three Fiber", "React 18 + TypeScript + Vite, Three.js"],
             ["Data", "MongoDB", "SQLite + compressed arrays, hashed runs"],
             ["Physics", "Steady state: Q = N·I²·R, T = Tamb + Q·Rth", "Transient per-cell network, BMS in the loop"],
             ["Baseline", "59.6 °C, fails on temperature", "43.96 °C; fails on charge time (124.5 min)"],
             ["Cost ratio", "A 1.15×, B 0.90×", "A 1.04×, B 1.02× (itemised BOM)"],
             ["Claims dropped", "\"< 1 s per slider move\", \"0 installs\", runaway onset as a limit",
              "Solver time quoted instead: 0.18–0.36 s"]]
    table(s, xr, TOP + 0.46, [0.9, (wr - 0.9) / 2, (wr - 0.9) / 2], [0.3, 0.6, 0.6, 0.72, 0.6, 0.46, 0.85], rows2,
          size=9, first_col=True, name="Proposal to prototype table", plan_bottom=BOT)


def annex_gallery(d: Deck) -> None:
    s = d.content("Annexure D · Prototype screens",
                  notes="Four further screens from the running prototype: the run overview, the design indicators table, "
                        "the printable comparison report and the validation tab.")
    shots = [("s2b_results_overview.png", (530 / 2880, 0, (2880 - 2250) / 2880, 0.3),
              "Simulation results: peak 44.0 °C, energy 1,971.3 Wh, spread 4.70 °C, with live charts",
              "Run overview with playback"),
             ("s3b_compare_indicators.png", (0.04, 0, 0.05, 0.3),
              "Design indicators for Baseline, Option A and Option B, with feasibility per design",
              "Design indicators, side by side"),
             ("s4b_report_top.png", (0.17, 0, 0.17, 0.12),
              "Printable design comparison report: decision Option A, candidates and evidence",
              "Printable comparison report"),
             ("s6_validation.png", (530 / 2880, 0.2, (2880 - 2250) / 2880, 0.2),
              "Validation tab: consistency checks recomputed from the recorded run",
              "Validation checks recomputed from the run")]
    gap = 0.3
    fw = (CW - gap) / 2
    cap_h = 0.3
    rowh = (BOT - TOP - gap) / 2
    for i, (fname, crop, alt, cap) in enumerate(shots):
        x = LM + (i % 2) * (fw + gap)
        y = TOP + (i // 2) * (rowh + gap)
        avail = rowh - cap_h - 0.06
        w = fw
        if frame_height(SHOTS / fname, w, crop) > avail:
            lo, hi = 0.5, fw
            for _ in range(30):
                mid = (lo + hi) / 2
                lo, hi = (mid, hi) if frame_height(SHOTS / fname, mid, crop) <= avail else (lo, mid)
            w = lo
        fx = x + (fw - w) / 2
        f = Frame(s, SHOTS / fname, fx, y, w, crop=crop, url="localhost:8770", name=cap, alt=alt)
        text(s, x, y + f.h + 0.05, fw, cap_h, [P(B(cap, size=11), align="c")], name=f"Caption {cap}")


def references(d: Deck) -> None:
    s = d.new_slide()
    s.notes_slide.notes_text_frame.text = ("References for every datasheet, model and tool we cite, plus links to the "
                                           "repository and the demo video (to be added).")
    pw_, ph_ = Image.open(d.teliport).size
    picture(s, d.teliport, 0.4, 0.3, 0.42 * pw_ / ph_, 0.42, name="Logo Teliport Season 4", alt="Teliport Season 4 logo")
    tw, th = Image.open(d.tata).size
    picture(s, d.tata, SW - 0.4 - 1.05 * tw / th, 0.25, 1.05 * tw / th, 1.05, name="Logo Tata Elxsi",
            alt="Tata Elxsi logo")
    t = d.set_title(s, "References:", x=0.6, y=0.85, w=7.0, h=0.8, size=40, color="1E88E5", anchor="t")
    shadow(t, blur=1, dist=2, alpha=30, color=BLUE_D)
    refs = [
        "Tata Elxsi, \"Teliport Season 4, Case Study 2: Reusable digital platform for designing battery energy systems.\"",
        "Samsung SDI, \"Specification of product: INR21700-50E,\" v1.0, Oct. 2021.",
        "PLB, \"IFR26650-33A lithium iron phosphate cell datasheet.\"",
        "C.-H. Chen et al., \"Development of experimental techniques for parameterization of multi-scale lithium-ion "
        "battery models,\" J. Electrochem. Soc., vol. 167, 080534, 2020.",
        "V. Sulzer, S. G. Marquis, R. Timms, M. Robinson, S. J. Chapman, \"Python Battery Mathematical Modelling "
        "(PyBaMM),\" J. Open Res. Softw., vol. 9, no. 1, p. 14, 2021.",
        "M. Doyle, T. F. Fuller, J. Newman, \"Modeling of galvanostatic charge and discharge of the "
        "lithium/polymer/insertion cell,\" J. Electrochem. Soc., vol. 140, no. 6, 1993.",
        "T. G. Tranter et al., \"liionpack: a Python package for simulating packs of batteries with PyBaMM,\" "
        "J. Open Source Softw., 2022. [REF_TO_VERIFY]",
        "MathWorks, \"Simscape Battery\" documentation (commercial pack modelling).",
        "NREL, \"Battery Lifetime Analysis and Simulation Tool (BLAST),\" 2014 (ageing context).",
        "Argonne National Laboratory, \"BatPaC: battery performance and cost model\" (cost context)."]
    text(s, 0.75, 1.75, 11.6, 4.3, [bl(B(r, size=10, raw="[REF_TO_VERIFY]" in r), after=6) for r in refs],
         name="References list")
    y = 6.2
    for i, (lab, val) in enumerate((("GitHub repo:", "[LINK_TO_ADD]  confirm which repository is public"),
                                    ("Demo video:", "[LINK_TO_ADD]  hosted link to the 3-minute demo"))):
        text(s, 0.75 + i * 6.0, y, 5.8, 0.36, [P(B(lab + "  ", size=11.5), R(val, size=11, color=TAG_FG, raw=True))],
             anchor="m", name=f"Link {lab}")
    connector(s, 0.75, y - 0.12, SW - 0.75, y - 0.12, color=GRID, width=1.0, tail=False, name="Links rule")


def slide_thanks(d: Deck) -> None:
    s = d.new_slide()
    bg = picture(s, BRAND / "s4_title_bg.png", 0, 0, SW, SH, name="Season 4 background",
                 alt="Teliport Season 4 background with the Tata Elxsi logo")
    send_to_back(s, bg)
    pw_, ph_ = Image.open(d.teliport).size
    picture(s, d.teliport, 0.42, 0.3, 0.6 * pw_ / ph_, 0.6, name="Logo Teliport Season 4", alt="Teliport Season 4 logo")
    t = d.set_title(s, "THANK YOU", x=2.6, y=2.2, w=8.1, h=1.5, size=80, color=BLUE_D, align="c")
    shadow(t, blur=2, dist=4, alpha=30, color=SKY)
    text(s, 2.9, 3.7, 7.5, 0.4, [P(B("VOLTTWIN STUDIO · TEAM OCEANX", size=16, color="1E88E5", spc=1.0), align="c")],
         name="Thanks subtitle")
    text(s, 2.9, 4.12, 7.5, 0.34, [P(R("Aditya Aniket Jena  |  Gunjan Shrivastava  |  Himanshu Tripathi", size=13,
                                       color=NAVY), align="c")], name="Team names")
    for i, (lab, val) in enumerate((("GitHub", "[LINK_TO_ADD]"), ("Demo video", "[LINK_TO_ADD]"))):
        x = 4.0 + i * 2.75
        box(s, x, 4.75, 0.62, 0.62, fill=WHITE, line=MUTED, dash=True, radius=0.05, name=f"QR placeholder {lab}")
        text(s, x + 0.72, 4.75, 1.9, 0.62, [P(B(lab, size=11)), P(R(val, size=9.5, color=TAG_FG, raw=True))],
             anchor="m", name=f"Link {lab}")
    s.notes_slide.notes_text_frame.text = "Thank you. Links to the repository and the demo video are on this slide."


def main() -> None:
    sample = json.loads(SAMPLE.read_text())
    d = Deck()
    slide_title(d)
    slide_problem(d)
    slide_solution(d)
    slide_proto1(d)
    slide_proto2(d)
    slide_architecture(d)
    slide_engineering(d, sample)
    slide_verification(d)
    slide_results(d, sample)
    slide_robustness(d)
    slide_edge(d)
    slide_feasibility(d)
    slide_impact(d)
    annex_inputs(d)
    annex_checks(d)
    annex_traceability(d)
    annex_gallery(d)
    references(d)
    slide_thanks(d)
    d.save()
    print(f"wrote {OUT} ({len(d.prs.slides)} slides)")
    if not FONTS.ok:
        print("note: Poppins/Inter not found in ~/Library/Fonts, so the fit check used rough estimates")
    for w in WARNINGS:
        print("WARN", w)


if __name__ == "__main__":
    main()
