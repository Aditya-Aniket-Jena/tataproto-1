#!/usr/bin/env python3
"""Build deck/final_pitch_deck_w1.pptx: the VoltTwin Studio pitch deck in the style of the Season 3 "Winner 1" deck.

A second, independent deck; deck/build_deck.py (Winner 2 style) is untouched and only imported for its text, table,
chart and picture helpers. Visual language here: Teliport logo top-left, a blue title bar, the Tata Elxsi logo top-right,
an italic subtitle with red highlights, orange-bordered boxes, amber-header tables with light-yellow first columns,
dashed column dividers, IMPLEMENTED / PARTIAL / FUTURE badges and a bottom tab bar with the active tab filled.

Every number is the same verified data as the other deck (traced in deck/deck_blueprint.md); team judgements and
missing links are tagged TO CONFIRM / LINK_TO_ADD.

Run:   python -I deck/build_deck_w1.py
"""
from __future__ import annotations

import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_deck as core  # noqa: E402
from build_deck import (B, P, R, Frame, In, badge, bl, box, chart_frame, connector, data_labels, dot,  # noqa: E402
                        eq, frame_height, icon, icon_circle, line_series, link, picture, point_fill, quiet_axes, ramp,
                        rgb, series_fill, table, tag, text, text_height, xy_axes, gradient)
from PIL import Image  # noqa: E402
from pptx.chart.data import CategoryChartData, XyChartData  # noqa: E402
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION, XL_MARKER_STYLE, XL_TICK_LABEL_POSITION  # noqa: E402
from pptx.enum.shapes import MSO_SHAPE  # noqa: E402
from pptx.util import Pt  # noqa: E402

DECK = core.DECK
SHOTS = core.SHOTS
BRAND = core.BRAND
OUT = DECK / "final_pitch_deck_w1.pptx"

# ---------------------------------------------------------------- Winner 1 palette
TB, NAVY, WHITE = "3D85C6", "0B2A5B", "FFFFFF"
HB, HO, HG, HR = "2E75B6", "C8650F", "2E8B3E", "E03131"
OB, AMB, YEL, YEL2 = "F5A623", "FBBF45", "FFF2CC", "FFF8E1"
GREENROW, TABTXT, DASH = "C3F08A", "2E64B0", "B8651B"
PINK, PINKLINE, MUTED = "FDEDEC", "F28B82", "4D5F7A"
PASS, FAIL, WARN = "2E8B3E", "D32F2F", "D4720B"
S_BASE, S_A, S_B = core.S_BASE, core.S_A, core.S_B
SW, SH = core.SW, core.SH
LM, RM = 0.18, 13.153
TABS = ["PROBLEM & SOLUTION", "SYSTEM ARCHITECTURE", "IMPLEMENTATION FLOW", "DESIGNS & SCENARIO", "RESULTS",
        "CONSTRAINTS & ROADMAP"]
TAB_Y = 7.1
BOT = 7.02

core.GRID = "F5C26B"   # table grid and frame border: orange, as in the reference deck
core.PANEL = YEL       # first table column: light yellow


# ---------------------------------------------------------------- helpers
def md(t: str, **st) -> list:
    """'**bold**' and '~~red bold~~' markup -> runs."""
    out = []
    for part in re.split(r"(\*\*.+?\*\*|~~.+?~~)", t):
        if not part:
            continue
        if part.startswith("**"):
            out.append(B(part[2:-2], **st))
        elif part.startswith("~~"):
            out.append(B(part[2:-2], **{**st, "color": HR}))
        else:
            out.append(R(part, **st))
    return out


def mb(t: str, size=9.5, after=1.5, bullet="•", bcolor=NAVY, **st) -> dict:
    return bl(*md(t, size=size, **st), after=after, bullet=bullet, bcolor=bcolor)


def mp(t: str, size=9.5, align="l", after=0.0, **st) -> dict:
    return P(*md(t, size=size, **st), align=align, after=after)


def heading(s, x, y, w, label, color=HB, size=13, align="c", h=0.3):
    return text(s, x, y, w, h, [P(B(label, size=size, color=color), align=align)], anchor="m",
                name=f"Heading {label[:30]}", limit=1.0)


def obox(s, x, y, w, h, line=OB, fill=WHITE, lw=1.25, dash=False, name="Box", radius=0.07):
    return box(s, x, y, w, h, fill=fill, line=line, line_w=lw, radius=radius, dash=dash, name=name)


def otext(s, x, y, w, h, paras, line=OB, fill=WHITE, size=9.5, inset=(0.1, 0.06, 0.1, 0.05), anchor="t",
          name="Box text", lw=1.25, dash=False):
    return text(s, x, y, w, h, paras, {"size": size}, fill=fill, line=line, line_w=lw, radius=0.07, inset=inset,
                anchor=anchor, name=name, dash=dash)


def level_header(s, x, y, w, h, title, subtitle, size=15):
    return text(s, x, y, w, h, [P(B(title, size=size, color=NAVY), align="c"),
                                P(B(subtitle, size=10, color=HO, italic=True), align="c")],
                fill="FFF0BF", line=OB, line_w=1.25, radius=0.08, anchor="m", name=f"Level header {title[:24]}")


def subhead(s, x, y, w, label, color=HB, size=10.5):
    return text(s, x, y, w, 0.24, [P(B(label, size=size, color=color))], name=f"Subhead {label[:24]}", limit=1.0)


def atable(s, x, y, widths, heights, rows, first_col=True, **kw):
    kw.setdefault("size", 9)
    return table(s, x, y, widths, heights, rows, head_fill=AMB, head_color=NAVY, first_col=first_col, **kw)


STATUS = {"IMPLEMENTED": ("EAF7E4", "4CAF50", PASS, "✓ IMPLEMENTED"), "PARTIAL": ("FFF4D6", OB, WARN, "● PARTIAL"),
          "FUTURE": ("FDECEC", "E53935", FAIL, "○ FUTURE"), "PASS": ("EAF7E4", "4CAF50", PASS, "✓ PASS"),
          "WARN": ("FFF4D6", OB, WARN, "! WARNING"),
          "FAIL": ("FDECEC", "E53935", FAIL, "✕ FAIL")}


def status(s, x, y, w, h, kind, size=9.5):
    fill, line, fg, label = STATUS[kind]
    return text(s, x, y, w, h, [P(B(label, size=size, color=fg), align="c")], fill=fill, line=line, line_w=1.25,
                radius=0.06, anchor="m", name=f"Status {kind}", chk=False)


def vdash(s, x, y1=0.78, y2=7.0):
    return connector(s, x, y1, x, y2, color=DASH, width=1.0, tail=False, dash=True, name="Dashed divider")


def hdash(s, x1, x2, y):
    return connector(s, x1, y, x2, y, color=DASH, width=1.0, tail=False, dash=True, name="Dashed rule")


def para_box(s, x, y, w, h, title, items, title_color=HB, size=9.5, line=OB, fill=WHITE, after=1.5, bullet="•"):
    """Orange-bordered box: bold coloured title line, then bullet items with **bold** markup."""
    paras = [P(B(title, size=size + 1, color=title_color), after=2)] + [mb(t, size=size, after=after, bullet=bullet)
                                                                        for t in items]
    return otext(s, x, y, w, h, paras, line=line, fill=fill, size=size, name=f"Box {title[:24]}")


class W1Deck(core.Deck):
    def header(self, s, title, sub=None):
        pw, ph = Image.open(self.teliport).size
        picture(s, self.teliport, 0.12, 0.12, 0.48 * pw / ph, 0.48, name="Logo Teliport Season 4",
                alt="Teliport Season 4 logo")
        bar = box(s, 2.1, 0.12, 10.15, 0.5, fill=TB, name="Title bar")
        core.send_to_back(s, bar)
        self.set_title(s, title.upper(), x=2.15, y=0.12, w=10.05, h=0.5, size=23, color=WHITE, align="c")
        tw, th = Image.open(self.tata).size
        h = 0.56
        picture(s, self.tata, SW - 0.14 - h * tw / th, 0.08, h * tw / th, h, name="Logo Tata Elxsi",
                alt="Tata Elxsi logo")
        if sub:
            text(s, 1.2, 0.66, 10.95, 0.44, [P(*sub, align="c")], {"size": 12, "italic": True}, anchor="m",
                 name="Subtitle")

    def tabs(self, s, active):
        connector(s, 0, TAB_Y, SW, TAB_Y, color=TB, width=1.5, tail=False, name="Tab bar rule")
        colw = SW / len(TABS)
        for i, lab in enumerate(TABS):
            x = i * colw
            act = lab == active
            if act:
                box(s, x + 0.06, TAB_Y + 0.02, colw - 0.12, SH - TAB_Y - 0.03, fill=TB,
                    shape=MSO_SHAPE.ROUND_2_SAME_RECTANGLE, name="Active tab")
            text(s, x, TAB_Y + 0.03, colw, SH - TAB_Y - 0.05,
                 [P(B(lab, size=10.5, color=WHITE if act else TABTXT), align="c")], anchor="m",
                 name=f"Tab {lab}{' (active)' if act else ''}", chk=False)

    def page(self, title, tab=None, sub=None, notes=None):
        s = self.new_slide()
        self.header(s, title, sub)
        if tab:
            self.tabs(s, tab)
        if notes:
            s.notes_slide.notes_text_frame.text = notes
        return s

    def save(self) -> None:
        self.prs.save(OUT)


def red_sub(*parts):
    """Subtitle runs: plain navy italic, with ~~red~~ bold-italic highlights."""
    runs = []
    for part in re.split(r"(~~.+?~~)", " ".join(parts)):
        if part.startswith("~~"):
            runs.append(B(part[2:-2], size=12, color=HR, italic=True))
        elif part:
            runs.append(R(part, size=12, italic=True, color=NAVY))
    return runs


# ================================================================ slides
def s_title(d: W1Deck) -> None:
    s = d.new_slide()
    bg = picture(s, BRAND / "s4_title_bg.png", 0, 0, SW, SH, name="Season 4 background",
                 alt="Teliport Season 4 background with the Tata Elxsi logo and the line Think. Build. Create. Win")
    core.send_to_back(s, bg)
    pw, ph = Image.open(d.teliport).size
    picture(s, d.teliport, 3.35, 2.0, 1.15 * pw / ph, 1.15, name="Logo Teliport Season 4", alt="Teliport Season 4 logo")
    text(s, 2.6, 3.35, 5.8, 0.5, [P(B("Case Study No. 2 – Battery Energy Systems", size=17, color=NAVY), align="c")],
         name="Case study line")
    t = d.set_title(s, "VOLTTWIN STUDIO", x=2.9, y=3.85, w=5.2, h=0.75, size=38, color=TB, align="c")
    core.shadow(t, blur=1, dist=2, alpha=25, color=NAVY)
    text(s, 2.9, 4.6, 5.2, 0.36, [P(B("Test a battery module before you build it", size=13, color=HO), align="c")],
         name="Tagline")
    hero = SHOTS / "s5_home_hero.png"
    iw, ih = Image.open(hero).size
    picture(s, hero, 8.55, 1.05, 2.1 * iw / ih, 2.1, name="Exploded module from the app",
            alt="VoltTwin home screen: exploded view of the 13S9P module")
    text(s, 8.2, 3.45, 3.9, 0.55, [P(B("TEAM OCEANX", size=24, color=NAVY), align="c")], name="Team label")
    text(s, 8.2, 4.05, 3.9, 1.3, [P(B(n, size=15, color=NAVY), align="c", after=3) for n in
                                  ("Aditya Aniket Jena", "Gunjan Shrivastava", "Himanshu Tripathi")], name="Team names")
    s.notes_slide.notes_text_frame.text = ("VoltTwin Studio lets an engineer build a battery module on screen, charge it "
                                           "and read every cell before ordering hardware. Team OCEANX.")


def s_problem(d: W1Deck) -> None:
    s = d.page("Battery module design: problem & solution", "PROBLEM & SOLUTION",
               sub=[B("“IMPROVE CHARGING SPEED, AND WHAT ELSE BREAKS?”", size=15, color=HR, italic=True)],
               notes="The brief's tension, what goes wrong with today's methods, our objectives (the five limits), the "
                     "three-layer solution, a system overview, why it works and how the BMS handles heat.")
    y0 = 1.13
    c1x, c1w = LM, 4.1
    c2x, c2w = 4.5, 4.25
    c3x, c3w = 8.95, RM - 8.95
    vdash(s, 4.38, y0, BOT)
    vdash(s, 8.85, y0, BOT)
    # column 1
    heading(s, c1x, y0, c1w, "THE BIG PROBLEM")
    otext(s, c1x, y0 + 0.32, c1w, 1.5,
          [mp("**ONE DESIGN CHANGE, SIX SUBSYSTEMS**", size=10.5, align="c", after=2),
           mb("Cells, **S×P**, layout and cooling are chosen **together**"),
           mb("Heat grows with **current squared (I²R)**"),
           mb("The **BMS derates** current near the 45 °C charge limit"),
           mb("**Mass, volume and cost** move with every choice"),
           mb("Brief: one gain *“may negatively affect temperature, safety, weight, battery life, or cost”*")],
          name="Big problem box")
    heading(s, c1x, y0 + 1.9, c1w, "TECHNICAL CONSEQUENCES")
    otext(s, c1x, y0 + 2.22, c1w, 1.34,
          [mb("Hand maths misses the **binding limit**: 59.6 °C predicted, real failure is **charge time**"),
           mb("Hotspots hide **between temperature probes**"),
           mb("Prototypes fail **late**, after hardware is ordered"),
           mb("Cost guesses drift: **0.90×** estimated, **1.02×** itemised")], name="Consequences box")
    heading(s, c1x, y0 + 3.64, c1w, "EXISTING METHODS & LIMITATIONS")
    rows = [["METHOD", "LIMITATION"],
            ["Spreadsheet", "Steady-state I²R: no per-cell spread, no BMS, no transient"],
            ["Commercial multiphysics", "Paid licence and model-building time; slow to iterate"],
            ["PyBaMM", "Electrochemical cell models; one cell, no BMS logic"],
            ["liionpack", "Packs by scripting; no 3D layout or requirement checks"]]
    atable(s, c1x, y0 + 3.96, [1.32, c1w - 1.32], [0.28, 0.36, 0.36, 0.36, 0.36], rows, size=8.5,
           align=["c", "c"], name="Existing methods table", plan_bottom=BOT)
    # column 2
    heading(s, c2x, y0, c2w, "OUR OBJECTIVES")
    otext(s, c2x, y0 + 0.32, c2w, 1.62,
          [mb("Charge **10 → 100% SOC in ≤ 90 min** at 35 °C ambient"),
           mb("Keep the **peak cell temperature ≤ 55 °C**"),
           mb("Module **mass ≤ 15 kg**, **usable energy ≥ 1,800 Wh**"),
           mb("**Nominal voltage within 45–51 V** (48 V class)"),
           mb("Compare **≥ 2 designs against a baseline**, one scenario"),
           mb("Trace **every number to a source** and a hashed run")], fill="FFFDF3", name="Objectives box")
    heading(s, c2x, y0 + 2.04, c2w, 'THE "THREE-LAYER" SOLUTION:')
    obox(s, c2x, y0 + 2.36, c2w, BOT - y0 - 2.36, line=OB, fill="FFFDF8", name="Three-layer frame")
    layers = [("1", "MODEL", "(THE TWIN)", HB, "E8F1FB",
               ["**Per-cell** electrical + thermal network", "**117–195 cells**; the 3D layout sets each heat path"]),
              ("2", "CHECK", "(THE GUARD)", HO, "FFF4E0",
               ["**BMS in the loop:** warn → derate → cutoff", "**Five limits** checked for every design"]),
              ("3", "TRACE", "(THE TRUST)", HG, "EAF7E4",
               ["**Run ID, design + scenario hashes**", "Every input keeps its **source**"])]
    ly = y0 + 2.46
    lh = (BOT - ly - 0.1 - 2 * 0.1) / 3
    lw = 2.72
    for n, t1, t2, col, fill, pts in layers:
        badge(s, c2x + 0.22, ly + 0.17, n, d=0.27, fill=NAVY)
        text(s, c2x + 0.4, ly + 0.03, lw - 0.3, 0.26, [P(B(t1 + " ", size=10.5, color=NAVY), B(t2, size=10.5, color=col))],
             name=f"Layer title {t1}")
        otext(s, c2x + 0.1, ly + 0.32, lw, lh - 0.34, [mb(p, size=8.8, after=1) for p in pts], line=col, fill=fill,
              lw=1.0, size=8.8, inset=(0.07, 0.03, 0.06, 0.03), name=f"Layer {t1}")
        ly += lh + 0.1
    hero = SHOTS / "s5_home_hero.png"
    iw, ih = Image.open(hero).size
    hw = c2w - lw - 0.3
    picture(s, hero, c2x + lw + 0.2, y0 + 2.75, hw, hw * ih / iw, name="Module render",
            alt="Exploded 13S9P module render from the VoltTwin home screen")
    icon(s, "shield-check", c2x + lw + 0.2 + hw / 2 - 0.3, BOT - 0.85, 0.6, "navy")
    # column 3
    heading(s, c3x, y0, c3w, "SYSTEM OVERVIEW")
    oy, oh = y0 + 0.32, 1.72
    box(s, c3x, oy, c3w, oh, fill="F7F9FC", line="4A5A6A", line_w=1.0, radius=0.12, name="Overview frame")
    ins = [("Cell datasheet", "battery-charging"), ("S×P + 3D layout", "boxes"), ("Cooling + ambient", "fan"),
           ("Limits", "list-checks")]
    bx, bw, bh = c3x + 0.1, 1.42, 0.3
    ib = []
    for k, (t, ic) in enumerate(ins):
        y = oy + 0.12 + k * (bh + 0.1)
        icon(s, ic, bx, y + 0.02, 0.26)
        ib.append(text(s, bx + 0.3, y, bw - 0.3, bh, [P(B(t, size=8.5), align="c")], fill="FDEBD8", line="E5A779",
                       anchor="m", name=f"Overview in {t}"))
    mx = bx + bw + 0.28
    mw = 1.28
    solver = text(s, mx, oy + 0.12, mw, oh - 0.24,
                  [P(B("SOLVER", size=9, color=NAVY), align="c", after=3), P(R("Electrical", size=8.5), align="c"),
                   P(R("⇅", size=9, color=HB), align="c"), P(R("Thermal", size=8.5), align="c"),
                   P(R("⇅", size=9, color=HB), align="c"), P(R("BMS", size=8.5), align="c")],
                  fill="DCEDD3", line="6AA84F", dash=True, anchor="m", name="Overview solver")
    for b in ib:
        link(s, b, 3, solver, 1, color=NAVY, width=0.9, name="Overview arrow")
    ox = mx + mw + 0.25
    ow = c3x + c3w - 0.1 - ox
    outs = ["Per-cell results", "Limit checks", "Best design", "CSV · HTML · JSON"]
    for k, t in enumerate(outs):
        y = oy + 0.12 + k * (bh + 0.1)
        o = text(s, ox, y, ow, bh, [P(B(t, size=7.5, color=WHITE), align="c")], fill=TB, anchor="m",
                 inset=(0.03, 0, 0.03, 0), name=f"Overview out {t}")
        link(s, solver, 3, o, 1, color=NAVY, width=0.9, name="Overview arrow")
    heading(s, c3x, y0 + 2.12, c3w, "WHY THE SOLUTION WORKS ?", color=HG)
    otext(s, c3x, y0 + 2.44, c3w, 1.62,
          [mp("**Electrical network** → current in every cell", size=10, after=2, color=NAVY),
           mp("**Thermal network** → heat path of every cell", size=10, after=2),
           mp("**BMS model** → the derating a spreadsheet misses", size=10, after=2),
           mp("**Requirement checks** → pass / fail with margin", size=10, after=2),
           mp("**Hashed runs** → results anyone can rerun", size=10)], line=OB, name="Why it works box")
    heading(s, c3x, y0 + 4.14, c3w, "WHEN CELLS RUN HOT: BMS STRATEGY", color=HR)
    otext(s, c3x, y0 + 4.46, c3w, BOT - y0 - 4.46,
          [mb("**Warn** within 5 °C of the 45 °C charge limit", size=9.5),
           mb("**Derate** current linearly within 3 °C (10% floor)", size=9.5),
           mb("**Cut off** at the limit", size=9.5),
           mb("Every **parallel branch** held to its current limit", size=9.5),
           mb("Charge ends on the **CV taper at C/20**", size=9.5)], line=OB, name="BMS strategy box")


def s_architecture(d: W1Deck) -> None:
    s = d.page("System architecture", "SYSTEM ARCHITECTURE",
               sub=red_sub("VoltTwin couples a ~~per-cell electrical network, a thermal network and a BMS controller~~",
                           "in one transient solve, driven by a ~~single versioned design file~~ that every model,",
                           "check and report reads."),
               notes="Left: the coupled simulation architecture and the software stack. Right: the per-cell "
                     "electro-thermal model, its equations, solver and self-checks.")
    y0 = 1.14
    lw = 6.3
    heading(s, LM, y0, lw, "COUPLED SIMULATION ARCHITECTURE", size=13.5)
    cy, ch = y0 + 0.32, 3.12
    box(s, LM, cy, lw, ch, fill="FAFCFF", line="6FA8DC", line_w=1.25, dash=True, radius=0.1, name="Architecture frame")
    ins = [("CELL DATASHEET", "50E · IFR26650-33A"), ("S×P + 3D LAYOUT", "117–195 cells"),
           ("COOLING", "passive · air · plate · liquid"), ("LIMITS", "5 requirements")]
    iw = (lw - 0.3 - 3 * 0.12) / 4
    tops = []
    for k, (t, sub) in enumerate(ins):
        tops.append(text(s, LM + 0.15 + k * (iw + 0.12), cy + 0.12, iw, 0.5,
                         [P(B(t, size=9, color=NAVY), align="c"), P(B(sub, size=8.5, color=HO), align="c")],
                         fill="FFF0BF", line=OB, line_w=1.25, radius=0.05, anchor="m", name=f"Arch input {t}"))
    l1 = text(s, LM + 0.3, cy + 0.88, 2.7, 0.56, [P(B("Level 1: Electrical network", size=9.5, color=HR), align="c"),
                                                  P(B("parallel-group Kirchhoff balance", size=8.5, color=HO),
                                                    align="c")],
              fill="FFF0BF", line=OB, line_w=1.25, radius=0.05, anchor="m", name="Arch level 1")
    l2 = text(s, LM + lw - 0.3 - 2.7, cy + 0.88, 2.7, 0.56,
              [P(B("Level 2: Thermal network", size=9.5, color=HR), align="c"),
               P(B("node per cell, sparse backward Euler", size=8.5, color=HO), align="c")],
              fill="FFF0BF", line=OB, line_w=1.25, radius=0.05, anchor="m", name="Arch level 2")
    l3 = text(s, LM + 0.9, cy + 1.66, lw - 1.8, 0.5,
              [P(B("Level 3: BMS controller (CC–CV) · warn → derate → cutoff, every step", size=9.5, color=HR),
                 align="c")], fill="FFF0BF", line=OB, line_w=1.25, radius=0.05, anchor="m", name="Arch level 3")
    o1 = text(s, LM + 0.15, cy + 2.4, 2.9, 0.58, [P(B("Checks: 5 limits + heat balance + energy audit", size=9,
                                                      color=NAVY), align="c")],
              fill="FFF0BF", line=OB, line_w=1.25, radius=0.05, anchor="m", name="Arch checks")
    o2 = text(s, LM + lw - 0.15 - 2.9, cy + 2.4, 2.9, 0.58,
              [P(B("Output: per-cell current, temperature, SOC + hashed run", size=9, color=NAVY), align="c")],
              fill="FFF0BF", line=OB, line_w=1.25, radius=0.05, anchor="m", name="Arch output")
    for k, t in enumerate(tops):
        link(s, t, 2, l1 if k < 2 else l2, 0, color=TB, width=1.25, name="Arch arrow")
    link(s, l1, 2, l3, 0, color=TB, width=1.25, name="Arch arrow")
    link(s, l2, 2, l3, 0, color=TB, width=1.25, name="Arch arrow")
    link(s, l1, 3, l2, 1, color=HR, width=1.25, name="I²R heat arrow")
    link(s, l3, 2, o1, 0, color=TB, width=1.25, name="Arch arrow")
    link(s, l3, 2, o2, 0, color=TB, width=1.25, name="Arch arrow")
    text(s, LM + 3.08, cy + 0.9, lw - 6.15 + 0.03, 0.24, [P(B("I²R", size=8.5, color=HR), align="c")],
         name="Heat label", chk=False)
    sy = cy + ch + 0.1
    heading(s, LM, sy, lw, "SOFTWARE STACK", size=13.5)
    rows = [["PACKAGE", "DESCRIPTION", "KEY FILES"],
            ["apps/web", "React UI: workbench, 3D viewport, results, compare, reports", "Workbench.tsx · Viewport.tsx"],
            ["packages/domain", "Design contract, geometry, layouts, validation", "geometry.py · editor.ts"],
            ["services/simulation", "Electrical, thermal, BMS control, network solver, checks", "network.py · thermal.py"],
            ["services/api", "FastAPI app, job supervisor, worker, SQLite storage", "main.py · jobs.py"],
            ["tests", "pytest domain 40 · simulation 20 · API 9; JS 12; browser", "test_network.py · *.mjs"]]
    atable(s, LM, sy + 0.32, [1.45, 3.05, lw - 0.55 - 4.5], [0.27] + [0.34] * 5, rows, size=8.5,
           align=["c", "c", "c"], name="Software stack table", plan_bottom=BOT - 0.0,
           margins=(0.05, 0.02, 0.05, 0.02))
    text(s, LM + lw - 0.5, sy + 0.5, 0.5, 1.6, [P(B("TOTAL", size=9, color=HR), align="c"),
                                               P(R("6 sim modules", size=7.5, color=HR, italic=True), align="c"),
                                               P(R("69 pytest", size=7.5, color=HR, italic=True), align="c"),
                                               P(R("12 JS", size=7.5, color=HR, italic=True), align="c"),
                                               P(R("11-step e2e", size=7.5, color=HR, italic=True), align="c")],
         anchor="m", name="Stack total", chk=False)
    vdash(s, LM + lw + 0.14, y0, BOT)
    # right: per-cell model
    rx = LM + lw + 0.3
    rw = RM - rx
    text(s, rx + 0.4, y0, rw - 0.8, 0.56, [P(B("ELECTRO-THERMAL MODEL (PER CELL)", size=13.5, color=HO), align="c"),
                                           P(B("From datasheet to cell temperature", size=10, color=HB, italic=True),
                                             align="c")],
         fill="EAF3FC", line="9FC5E8", line_w=1.0, radius=0.1, anchor="m", name="Model header")
    cw = (rw - 0.15) / 2
    lx, rx2 = rx, rx + cw + 0.15
    ty = y0 + 0.72
    para_box(s, lx, ty, cw, 1.36, "Electrical role:", size=9, items=
             ["**Purpose:** current and voltage of **every cell**",
              "**Mechanism:** Kirchhoff balance per **parallel group**",
              "**Advantage:** mismatched cells show **circulating current**"])
    eqs = [eq("G = Σ 1/R_i     E* = Σ(E_i/R_i)/G", font="Inter Medium", size=10.5),
           eq("V = E* − I/G     I_i = (E_i − V)/R_i", font="Inter Medium", size=10.5)]
    otext(s, lx, ty + 1.46, cw, 1.22,
          [P(B("Parallel-group balance:", size=10.5, color=HB), after=3)] + [P(*e, align="c", after=3) for e in eqs]
          + [mp("R constant: **25 mΩ** (50E), **18 mΩ** (LFP)", size=8.8, align="c")], name="Electrical equations")
    para_box(s, lx, ty + 2.78, cw, BOT - ty - 2.78, "BMS coupling:",
             ["Reads the **hottest cell** every step", "Warns at **T ≥ 40 °C**, derates from **42 °C**",
              "**Cuts off** at the 45 °C charge limit", "CC at **1C (44.1 A)**, CV taper to **C/20**"])
    para_box(s, rx2, ty, cw, 1.36, "Thermal network:",
             ["**One node per cell** + the enclosure", "Neighbour **conduction**, shielded **convection**",
              "Baseline: **118 nodes, 329 links**"])
    otext(s, rx2, ty + 1.46, cw, 1.22,
          [P(B("Per-cell energy balance:", size=10.5, color=HB), after=4),
           P(*eq("C_i dT_i/dt = I_i^2R_i + Σ_j G_{ij}(T_j − T_i)", font="Inter Medium", size=10), align="c", after=2),
           P(*eq("+ G_a(T_a − T_i) + G_b(T_b − T_i)", font="Inter Medium", size=10), align="c", after=3),
           mp("h = **7** W/m²K passive, **35** W/m²K forced", size=8.8, align="c")], name="Thermal equations")
    para_box(s, rx2, ty + 2.78, cw, BOT - ty - 2.78, "Solver and self-checks:",
             ["**Backward Euler**, sparse solve, step **≤ 2 s**", "**0.18–0.36 s** per full charge",
              "Energy vs quadrature **within 0.47 Wh**", "Current **conserved** in every group"])


def s_flow1(d: W1Deck) -> None:
    s = d.page("Implementation flow", "IMPLEMENTATION FLOW",
               notes="Levels 1–3: configure and preflight a design; run the transient charge; compare, recommend and "
                     "trace. Each level lists its purpose, key objective, mechanics and deliverables.")
    y0 = 0.76
    cw = (RM - LM - 0.4) / 3
    xs = [LM + i * (cw + 0.2) for i in range(3)]
    vdash(s, xs[1] - 0.1, y0, BOT)
    vdash(s, xs[2] - 0.1, y0, BOT)
    heads = [("Level 1 : Configure & preflight", "(One versioned design file)"),
             ("Level 2 : Transient simulation", "(Per-cell electro-thermal solve)"),
             ("Level 3 : Compare, recommend, trace", "(Decision and evidence layer)")]
    purposes = [("Build a module from **datasheet cells**, a **3D layout** and **cooling**; catch errors "
                 "**before** solving.", "Every field has a **source**: one **source of truth**."),
                ("Charge **10 → 100% SOC** at **35 °C**; the **BMS sets the current** each step.",
                 "Log **every cell**; close the **energy books**."),
                ("Rank only designs that **pass every limit**; failed ones stay **visible**.",
                 "Every number traces to a **run ID and two hashes**.")]
    for x, (t, sub), (pur, obj) in zip(xs, heads, purposes):
        level_header(s, x, y0, cw, 0.62, t, sub, size=14)
        text(s, x, y0 + 0.7, cw, 1.04, [P(B("Purpose:", size=10.5, color=TABTXT)), mp(pur, size=9.5, after=3),
                                         P(B("Key Objective:", size=10.5, color=TABTXT)), mp(obj, size=9.5)],
             {"size": 9.5}, fill=YEL2, radius=0.05, inset=(0.1, 0.05, 0.1, 0.04), name="Purpose box")
    yy = y0 + 1.82
    # Level 1
    x = xs[0]
    subhead(s, x, yy, cw, "Baseline design state (preflight)")
    rows = [["Field", "Value"], ["Cell (Samsung)", "INR21700-50E"], ["Topology", "13S × 9P = 117 cells"],
            ["Nominal / capacity", "47.2 V · 44.1 Ah"], ["Usable energy", "1.87 kWh"], ["Module mass", "10.39 kg"]]
    atable(s, x, yy + 0.27, [1.4, 1.5], [0.25] + [0.25] * 5, rows, size=8.5, name="Design state table",
           styles={(j, 1): dict(font="Poppins", bold=True) for j in range(1, 6)})
    Frame(s, SHOTS / "s1_workbench.png", x + 2.98, yy + 0.27, cw - 2.98, url="app", name="workbench mini",
          alt="Module workbench with the 13S9P baseline in 3D")
    text(s, x + 2.98, yy + 1.36, cw - 2.98, 0.4, [P(B("live workbench capture", size=7.5, color=MUTED, italic=True),
                                                    align="c")], name="Mini caption", chk=False)
    py = yy + 1.86
    text(s, x, py, cw, 0.46, [P(B("“One file drives every model, check and report.”", size=10.5, color=HR),
                                align="c")], line=HR, line_w=1.5, radius=0.12, anchor="m", name="Level 1 quote")
    para_box(s, x, py + 0.56, cw, BOT - py - 0.56 - 0.46, "Preflight checks (before any solve):",
             ["**Fit** of cells, holders and enclosure", "**Polarity** and parallel **groups**",
              "**Probe** coverage tied to cell IDs", "Mass and cost **BOM** from itemised parts",
              "Live readout: **47.2 V · 44.1 Ah · 1.87 kWh**"], title_color=HO, size=9)
    dy = BOT - 0.38
    text(s, x, dy, cw, BOT - dy, [P(B("Level 1 Deliverables: ", size=9.5, color=NAVY),
                                    R("contract · editor · preflight · BOM", size=9))],
         fill="FFF0BF", line=OB, line_w=1.25, radius=0.05, anchor="m", inset=(0.08, 0, 0.08, 0),
         name="Level 1 deliverables")
    # Level 2
    x = xs[1]
    subhead(s, x, yy, cw, "Scenario")
    rows = [["Setting", "Value"], ["Ambient / initial", "35.0 / 35.0 °C"], ["SOC window", "10 → 100%"],
            ["Protocol", "1C CC → CV to C/20"], ["Step / sampling", "≤ 2 s / 30 s"], ["Seed / variation", "42 / 0%"]]
    atable(s, x, yy + 0.27, [1.55, cw - 1.55], [0.25] * 6, rows, size=8.5, name="Scenario table",
           styles={(j, 1): dict(font="Poppins", bold=True) for j in range(1, 6)})
    py = yy + 1.86
    otext(s, x, py, cw, 1.28,
          [P(B("Solve pipeline (every step):", size=10, color=HO), after=2)] +
          [P(B(f"{k}. ", size=9, color=HB), *md(t, size=9), after=1) for k, t in enumerate(
              ["Compile the **thermal network** from the 3D layout", "Solve the **electrical balance** per group",
               "Add **I²R heat**, update every **cell node**", "BMS sets the **next current** (warn / derate)",
               "Record a **frame**; stop at the **C/20 taper**"], start=1)], name="Solve pipeline")
    otext(s, x, py + 1.34, cw, 0.84,
          [P(B("Recorded per run:", size=10, color=HO), after=2),
           mb("**256 / 171 / 116 frames** (Baseline / A / B)", size=8.8, after=0.5),
           mb("Per-cell **current, temperature, SOC**", size=8.8, after=0.5),
           mb("**Energy and heat ledger** (cells, enclosure, air)", size=8.8, after=0)], name="Recorded box")
    dy = BOT - 0.38
    text(s, x, dy, cw, BOT - dy, [P(B("Level 2 Deliverables: ", size=9.5, color=NAVY),
                                    R("solver · BMS · job workers · PyBaMM ref", size=9))],
         fill="FFF0BF", line=OB, line_w=1.25, radius=0.05, anchor="m", inset=(0.08, 0, 0.08, 0),
         name="Level 2 deliverables")
    # Level 3
    x = xs[2]
    subhead(s, x, yy, cw, "Requirement check (same for all)")
    rows = [["Requirement", "Limit", "Rule"], ["Charge time", "≤ 90 min", "to C/20 end"],
            ["Module mass", "≤ 15 kg", "itemised BOM"], ["Peak cell temp.", "≤ 55 °C", "hottest cell"],
            ["Usable energy", "≥ 1,800 Wh", "voltage window"], ["Nominal voltage", "45–51 V", "series count"]]
    atable(s, x, yy + 0.27, [1.35, 0.95, cw - 2.3], [0.25] * 6, rows, size=8.5, name="Requirement table",
           align=["l", "c", "c"])
    py = yy + 1.86
    otext(s, x, py, cw, 1.16,
          [P(B("Recommendation logic:", size=10, color=HO), after=2),
           mb("**Only eligible designs** are ranked", size=9),
           mb("Lower **mass, BOM and peak temperature** preferred", size=9),
           mb("**Min–max normalised**; weights **35 / 30 / 35**", size=9),
           mb("Result: **Option A**, the only eligible design", size=9)], name="Recommendation logic")
    otext(s, x, py + 1.22, cw, 0.96,
          [P(B("Traceability:", size=10, color=HO), after=2),
           mb("**Run ID**, **design hash**, **scenario hash**", size=9),
           mb("Inputs → models → checks, **source per input**", size=9),
           mb("Exports: **CSV, standalone HTML, validation JSON**", size=9)], name="Traceability box")
    dy = BOT - 0.38
    text(s, x, dy, cw, BOT - dy, [P(B("Level 3 Deliverables: ", size=9.5, color=NAVY),
                                    R("compare view · trade-off · trace log · report", size=9))],
         fill="FFF0BF", line=OB, line_w=1.25, radius=0.05, anchor="m", inset=(0.08, 0, 0.08, 0),
         name="Level 3 deliverables")


def s_flow2(d: W1Deck) -> None:
    s = d.page("Implementation flow", "IMPLEMENTATION FLOW",
               notes="Level 4: the BMS and protection logic, with the state machine. Level 5: verification and "
                     "testing. Middle: performance, accuracy and reliability numbers.")
    y0 = 0.76
    lw = 4.2
    level_header(s, LM, y0, lw, 0.62, "Level 4: BMS & Protection Logic", "(Safety layer inside the simulation)", 13.5)
    text(s, LM, y0 + 0.7, lw, 0.8, [P(B("Purpose:", size=10.5, color=TABTXT)),
                                     mp("Keep every cell inside the maker's **charge window** while charging as fast "
                                        "as the limits allow.", size=9.5)],
         fill=YEL2, radius=0.05, inset=(0.1, 0.05, 0.1, 0.04), name="L4 purpose")
    heading(s, LM, y0 + 1.58, lw, "✶ CHARGE CONTROLLER", color=HO, size=12, align="l")
    rows = [["Mode", "Behaviour"], ["NORMAL", "1C CC at 44.1 A"], ["WARNING", "hottest cell ≥ 40 °C"],
            ["DERATING", "derate from 42 °C"], ["CUTOFF", "hottest cell at 45 °C"],
            ["CV TAPER", "taper current to C/20"]]
    atable(s, LM, y0 + 1.9, [1.15, lw - 1.15 - 1.55], [0.25] + [0.26] * 5, rows, size=8.5, name="Mode table",
           styles={(j, 0): dict(font="Poppins", bold=True, color=NAVY) for j in range(1, 6)})
    tx = LM + lw - 1.5
    otext(s, tx, y0 + 1.9, 1.5, 1.55,
          [P(B("Thresholds", size=9.5, color=HO), align="c", after=2), mp("Warn: **5 °C**", size=8.5, align="c"),
           mp("Derate: **3 °C**", size=8.5, align="c"), mp("Floor: **10%**", size=8.5, align="c"),
           mp("Limit: **45 °C**", size=8.5, align="c"), mp("End: **C/20**", size=8.5, align="c")],
          name="Thresholds box", inset=(0.05, 0.05, 0.05, 0.04))
    otext(s, LM, y0 + 3.55, lw, 1.18,
          [P(B("Derating rule (checked on the baseline):", size=10, color=HB), after=3),
           P(*eq("I = I_{1C} × (T_{lim} − T_{max}) / 3 °C", font="Inter Medium", size=10.5), align="c", after=3),
           mp("(45 − 43.96) / 3 × 44.1 A = **15.3 A**, the current the run holds", size=9, align="c")],
          name="Derating rule")
    otext(s, LM, y0 + 4.82, lw, BOT - y0 - 4.82,
          [P(B("Level 4 Deliverables", size=10.5, color=NAVY), after=2),
           mb("CC–CV controller with **warn / derate / cutoff**", size=9),
           mb("**Per-branch** current limit", size=9),
           mb("Scheduled **fan-failure** scenario", size=9),
           mb("Seeded **±4%** cell-to-cell spread", size=9)], fill="FFF8D6", line=OB, name="L4 deliverables")
    vdash(s, LM + lw + 0.12, y0, BOT)
    # middle: FSM + performance
    mx = LM + lw + 0.25
    mw = 4.3
    heading(s, mx, y0, mw, "WHAT IF THE CELLS RUN HOT ?", size=13)
    fy = y0 + 0.36
    st = [("NORMAL", "1C CC · 44.1 A", "4CAF50", "EFF8EC", mx + 0.05, fy),
          ("WARNING", "T_max ≥ 40 °C", OB, "FFF5E1", mx + mw - 1.85, fy),
          ("DERATING", "I ↓ to 15.3 A", "E53935", "FDECEC", mx + mw - 1.85, fy + 1.0),
          ("CV TAPER", "I → C/20 (2.2 A)", NAVY, "EAF0FA", mx + 0.05, fy + 1.0)]
    nodes = []
    for lab, dsc, line, fill, x, y in st:
        nodes.append(text(s, x, y, 1.8, 0.62, [P(B(lab, size=10, color=NAVY), align="c"),
                                                P(B(dsc, size=8.5, color=line if line != OB else WARN), align="c")],
                          fill=fill, line=line, line_w=1.75, radius=0.05, anchor="m", name=f"State {lab}"))
    link(s, nodes[0], 3, nodes[1], 1, color=OB, width=1.5, name="Transition warn")
    link(s, nodes[1], 2, nodes[2], 0, color="E53935", width=1.5, name="Transition derate")
    link(s, nodes[2], 1, nodes[3], 3, color=NAVY, width=1.5, name="Transition taper")
    text(s, mx + 1.85, fy + 0.04, mw - 3.75, 0.26, [P(B("≥ 40 °C", size=8.5, color=WARN), align="c")],
         name="Label warn", chk=False)
    text(s, mx + mw - 0.95, fy + 0.66, 0.95, 0.3, [P(B("≥ 42 °C", size=8.5, color=FAIL), align="l")],
         name="Label derate", chk=False)
    text(s, mx + 1.85, fy + 1.34, mw - 3.75, 0.26, [P(B("112 min", size=8.5, color=NAVY), align="c")],
         name="Label taper", chk=False)
    text(s, mx + 0.05, fy + 1.7, mw - 0.1, 0.3,
         [P(B("CUTOFF at 45 °C was never reached: ", size=9, color=FAIL), R("derating held 43.96 °C", size=9))],
         anchor="m", name="Cutoff note")
    by = fy + 2.08
    hdash(s, mx, mx + mw, by - 0.04)
    blocks = [("gauge", "REAL-TIME PERFORMANCE", ["Solver: **0.18–0.36 s** per full charge",
                                                   "**2** solver worker processes", "Step **≤ 2 s**; up to **512 cells**"]),
              ("target", "ACCURACY CHECKS", ["Energy vs quadrature: **≤ 0.47 Wh**", "Heat balance **closes** per run",
                                             "Current **conserved** per group"]),
              ("shield-check", "SYSTEM RELIABILITY", ["Fan fails at 15 min → **120.2 min** charge",
                                                     "Failed designs **stay visible**",
                                                     "Calibration shown as **pending**"])]
    bh = (BOT - by - 2 * 0.1) / 3
    for k, (ic, t, pts) in enumerate(blocks):
        y = by + k * (bh + 0.1)
        box(s, mx, y, mw, bh, fill=WHITE, line=OB, line_w=1.0, radius=0.08, dash=True, name=f"Block {t}")
        icon(s, ic, mx + 0.1, y + 0.08, 0.36, "navy")
        text(s, mx + 0.52, y + 0.05, mw - 0.6, 0.26, [P(B(t, size=10.5, color=HO))], name=f"Block title {t}")
        text(s, mx + 0.52, y + 0.32, mw - 0.6, bh - 0.36, [mb(p, size=9, after=0.5) for p in pts], {"size": 9},
             name=f"Block text {t}")
    vdash(s, mx + mw + 0.12, y0, BOT)
    # right: Level 5
    rx = mx + mw + 0.25
    rw = RM - rx
    level_header(s, rx, y0, rw, 0.62, "Level 5 : Verification & Testing", "(Evidence a judge can rerun)", 13.5)
    text(s, rx, y0 + 0.7, rw, 0.62, [P(B("Purpose:", size=10.5, color=TABTXT)),
                                      mp("Prove the solver, the contract and the UI do what the slides say.", size=9.5)],
         fill=YEL2, radius=0.05, inset=(0.1, 0.05, 0.1, 0.04), name="L5 purpose")
    heading(s, rx, y0 + 1.4, rw, "✶ TEST SUITE", color=HO, size=12)
    rows = [["CATEGORY", "COUNT", "FRAMEWORK"], ["Domain contract & layouts", "40", "pytest"],
            ["Simulation network & reference", "20", "pytest"], ["API jobs & comparison", "9", "pytest"],
            ["JS unit tests (3 suites)", "12", "node:test"], ["Browser walkthrough", "11 steps", "Playwright"],
            ["Total", "69 + 12 + 11", "All passing"]]
    fills = {6: GREENROW}
    atable(s, rx, y0 + 1.72, [2.05, 0.95, rw - 3.0], [0.27] + [0.3] * 6, rows, size=8.5, name="Test suite table",
           align=["l", "c", "c"], fills=fills, styles={(6, i): dict(font="Poppins", bold=True) for i in range(3)})
    otext(s, rx, y0 + 3.92, rw, 1.12,
          [P(B("Benchmarks in the suite", size=10.5, color=NAVY), after=2),
           mb("**One-node analytical** thermal response", size=9), mb("**Energy conservation**; flat-OCV energy", size=9),
           mb("**2 s vs 0.25 s** step agreement", size=9)], name="Benchmarks box")
    otext(s, rx, y0 + 5.12, rw, BOT - y0 - 5.12,
          [P(B("Level 5 Deliverables", size=10.5, color=NAVY), after=2),
           mb("**69** pytest · **12** JS · **11-step** e2e", size=9),
           mb("Validation panel + **JSON evidence**", size=9),
           mb("Runs **locally**, no paid licence", size=9)], fill="FFF8D6", line=OB, name="L5 deliverables")


def s_designs(d: W1Deck) -> None:
    s = d.page("Design candidates & scenario details", "DESIGNS & SCENARIO",
               notes="The three designs compared under one scenario, why we chose them, the scenario settings and how "
                     "the input data is prepared. Links to the demo video and repository are to be added.")
    y0 = 0.74
    heading(s, LM, y0, 10.6, "DESIGNS COMPARED", size=13.5)
    rows = [["Property", "Baseline", "Option A", "Option B"],
            ["1. Cell", "Samsung INR21700-50E", "Samsung INR21700-50E", "PLB IFR26650-33A"],
            ["2. Chemistry", "NMC", "NMC", "LFP"],
            ["3. Topology", "13S9P", "13S9P", "15S13P"],
            ["4. Cells", "117", "117", "195"],
            ["5. Cooling", "Passive", "Forced air", "Passive"],
            ["6. Nominal voltage", "47.2 V", "47.2 V", "48.0 V"],
            ["7. Capacity", "44.1 Ah", "44.1 Ah", "42.9 Ah"],
            ["8. Usable energy", "1,873 Wh", "1,873 Wh", "1,853 Wh"],
            ["9. Envelope volume", "5.65 L", "5.65 L", "12.91 L"],
            ["10. Module mass", "10.39 kg", "10.87 kg", "21.26 kg"],
            ["11. Estimated BOM", "136.2 CU", "141.2 CU", "139.2 CU"],
            ["12. Frames recorded", "256", "171", "116"],
            ["13. Question it answers", "Does passive cooling make 90 min?", "Does a fan fix it cheaply?",
             "Do more LFP cells beat both?"]]
    tw = 10.6
    fills = {13: GREENROW}
    styles = {(j, 0): dict(font="Poppins", bold=True) for j in range(1, 14)}
    for i in range(4):
        styles[(13, i)] = dict(font="Poppins", bold=True)
    atable(s, LM, y0 + 0.32, [2.2, (tw - 2.2) / 3, (tw - 2.2) / 3, (tw - 2.2) / 3], [0.29] + [0.25] * 13, rows,
           size=9, name="Designs table", fills=fills, styles=styles, head_size=10, plan_bottom=4.6)
    rx = LM + tw + 0.2
    rw = RM - rx
    icon_circle(s, "video", rx + rw / 2, y0 + 0.5, d=0.62, fill=HR)
    text(s, rx, y0 + 0.86, rw, 0.26, [P(B("(DEMO VIDEO)", size=10, color=NAVY, italic=True), align="c")],
         name="Video label")
    text(s, rx, y0 + 1.12, rw, 0.3, [P(B("[LINK_TO_ADD]", size=10.5, color=core.TAG_FG, raw=True), align="c")],
         name="Video link")
    icon_circle(s, "github", rx + rw / 2, y0 + 1.86, d=0.62, fill=HR)
    text(s, rx, y0 + 2.22, rw, 0.26, [P(B("GITHUB PROJECT LINK", size=10, color=HR), align="c")], name="GitHub label")
    text(s, rx, y0 + 2.48, rw, 0.3, [P(B("[LINK_TO_ADD]", size=10.5, color=core.TAG_FG, raw=True), align="c")],
         name="GitHub link")
    icon(s, "link", rx + 0.1, y0 + 3.0, 0.45, "navy")
    text(s, rx + 0.55, y0 + 2.92, rw - 0.55, 0.9, [P(B("Prototype screens are in Appendix B", size=10.5, color=NAVY,
                                                     italic=True), align="c")], anchor="m", name="Appendix pointer")
    y1 = 4.72
    hdash(s, LM, RM, y1 - 0.06)
    w1 = 4.35
    heading(s, LM, y1, w1, "WHY THESE DESIGNS WERE SELECTED ?", size=12)
    otext(s, LM, y1 + 0.3, w1, BOT - y1 - 0.3,
          [mb("**Baseline:** the cheapest module, **passive** air; tests whether the brief's 90 min is reachable "
              "without cooling hardware.", size=9, after=2),
           mb("**Option A:** same cells and layout plus **forced air**; isolates the effect of cooling.", size=9,
              after=2),
           mb("**Option B:** a different **chemistry (LFP)** and **195 cells**; tests a heavier, cooler pack.",
              size=9)], name="Why designs box")
    w2 = 4.2
    x2 = LM + w1 + 0.15
    heading(s, x2, y1, w2, "SCENARIO & LIMITS", size=12)
    rows = [["Setting", "Value", "Source"], ["Ambient", "35 °C", "Scenario"], ["SOC", "10 → 100%", "Scenario"],
            ["Charge", "1C CC → CV, C/20", "50E datasheet"], ["Charge window", "0–45 °C", "Datasheets"],
            ["Limits", "90 min · 15 kg · 55 °C", "Requirements"]]
    atable(s, x2, y1 + 0.32, [1.15, 1.75, w2 - 2.9], [0.27] + [0.31] * 5, rows, size=8.5, name="Scenario limits",
           align=["c", "c", "c"], plan_bottom=BOT)
    x3 = x2 + w2 + 0.15
    w3 = RM - x3
    heading(s, x3, y1, w3, "INPUT DATA PREPARATION STEPS", size=12)
    steps = ["**Cell ledger:** capacity, voltage window, mass, charge limit from datasheets",
             "**Geometry → network:** 3D layout compiled to thermal nodes and links",
             "**Assumptions:** 25 / 18 mΩ resistance; h = 7 / 35 W/m²K",
             "**Cost units:** 1 CU = one 50E cell; enclosure 5 CU/kg",
             "**Hashing:** design and scenario hashed before every run"]
    yy = y1 + 0.34
    for t in steps:
        hgt, _ = text_height([mp(t, size=8.8)], {**core.BODY, "size": 8.8}, w3 - 0.28)
        connector(s, x3 + 0.02, yy + 0.09, x3 + 0.2, yy + 0.09, color=NAVY, width=1.0, name="Step arrow")
        box(s, x3, yy + 0.05, 0.08, 0.08, fill=WHITE, line=NAVY, shape=MSO_SHAPE.OVAL, name="Step node")
        text(s, x3 + 0.25, yy, w3 - 0.25, hgt + 0.06, [mp(t, size=8.8)], {"size": 8.8}, name="Prep step")
        yy += hgt + 0.06
    if yy > BOT + 0.01:
        core.WARNINGS.append(f"slide {core.Ctx.slide_no:02d} prep steps end at {yy:.2f}")


def pass_table(s, x, y, w, rows, name):
    hdr = [["Metric", "Value", "Threshold", "Status"]]
    data = []
    styles = {}
    for j, (m, v, t, ok) in enumerate(rows, start=1):
        data.append([m, v, t, "PASS" if ok else "✕ (FAIL)"])
        styles[(j, 3)] = dict(font="Poppins", bold=True, color=PASS if ok else FAIL)
        styles[(j, 0)] = dict(font="Poppins", bold=True)
        styles[(j, 1)] = dict(font="Poppins", bold=True)
    return atable(s, x, y, [1.25, 0.95, 0.9, w - 3.1], [0.27] + [0.27] * len(rows), hdr + data, size=9,
                  name=name, align=["l", "c", "c", "c"], styles=styles)


def s_results(d: W1Deck, sample: dict) -> None:
    s = d.page("Design results: baseline & option A", "RESULTS",
               notes="Top: the Baseline run in detail, why it fails on charge time. Bottom: Option A, which passes all "
                     "five limits, plus its heat balance and the fan-failure stress test.")
    frames = sample["designs"][0]["frames"]
    rh = 3.06
    for row in range(2):
        y = 0.74 + row * (rh + 0.12)
        if row:
            hdash(s, LM, RM, y - 0.07)
        label = ["BASELINE", "OPTION A"][row]
        sub = ["13S9P · PASSIVE AIR — DESIGN ANALYSIS", "13S9P · FORCED AIR — DESIGN ANALYSIS"][row]
        text(s, LM, y, 4.3, 0.52, [P(B(label + "   ", size=15, color="7A3E00"), B(sub, size=9.5, color="7A3E00"))],
             fill="FFE599", radius=0.12, anchor="m", inset=(0.15, 0, 0.1, 0), name=f"Row label {label}")
        desc = ["Passive module at 35 °C: the BMS derates current near the 45 °C charge limit, so the charge stretches. "
                "~~Key challenge:~~ derating, not heat, is the binding limit.",
                "Same cells and layout with a fan: heat leaves through the air, so the BMS never derates hard. "
                "~~Key challenge:~~ a fan failure, and 6.15 °C spread along the airflow."][row]
        text(s, LM + 4.45, y - 0.02, 4.65, 0.6, [mp(desc, size=9.2)], {"size": 9.2}, name=f"Row desc {label}")
        cy = y + 0.64
        chh = 1.42
        cw = 2.18
        if row == 0:
            data = XyChartData()
            for nm, vals in (("Hottest", [f["maxC"] for f in frames]), ("Coolest", [f["minC"] for f in frames]),
                             ("Limit 45 °C", [45.0, 45.0])):
                ser = data.add_series(nm)
                xsv = [f["t"] for f in frames] if len(vals) > 2 else [0, 125]
                for a, b in zip(xsv, vals):
                    ser.add_data_point(a, b)
            gf = s.shapes.add_chart(XL_CHART_TYPE.XY_SCATTER_LINES_NO_MARKERS, In(LM), In(cy), In(cw), In(chh), data)
            ch = gf.chart
            chart_frame(ch, legend=False, size=7.5)
            xy_axes(ch, 0, 125, 25, 34, 46, 4, size=7.5)
            for ser, (col, wd, dash) in zip(ch.plots[0].series, (("E53935", 2.0, False), (TB, 1.75, False),
                                                                  (FAIL, 1.0, True))):
                line_series(ser, col, wd, dash)
            gf.name = "Chart baseline temperatures"
            data = XyChartData()
            ser = data.add_series("Current")
            for f in frames:
                ser.add_data_point(f["t"], round(-f["currentA"], 2))
            gf = s.shapes.add_chart(XL_CHART_TYPE.XY_SCATTER_LINES_NO_MARKERS, In(LM + cw + 0.08), In(cy), In(cw),
                                    In(chh), data)
            ch = gf.chart
            chart_frame(ch, legend=False, size=7.5)
            xy_axes(ch, 0, 125, 25, 0, 50, 10, size=7.5)
            line_series(ch.plots[0].series[0], TB, 2.0)
            gf.name = "Chart baseline current"
            # heat map
            base = sample["designs"][0]
            fr = base["frames"][-1]
            temps, cells = fr["tempC"], base["cells"]
            tmin, tmax = fr["minC"], fr["maxC"]
            hx = LM + 2 * (cw + 0.08)
            pitch = 0.155
            gx = hx + (cw - 13 * pitch) / 2
            gy = cy + 0.1
            box(s, hx, cy, cw, chh, fill=WHITE, line="9FB3C8", line_w=0.75, dash=True, radius=0.06, name="Heat map frame")
            for idx, (c, r) in enumerate(cells):
                box(s, gx + c * pitch + 0.012, gy + r * pitch + 0.012, pitch - 0.024, pitch - 0.024,
                    fill=ramp((temps[idx] - tmin) / (tmax - tmin)), line=NAVY if idx == 58 else None, line_w=1.5,
                    shape=MSO_SHAPE.OVAL, name=f"Cell C{idx + 1:03d} {temps[idx]:.1f} °C")
            text(s, hx, gy + 9 * pitch + 0.02, cw, 0.2, [P(R(f"{tmin:.1f} → {tmax:.1f} °C · C059 outlined", size=7.5,
                                                            color=MUTED), align="c")], name="Heat map legend", chk=False)
            caps = [("TEMPERATURE (HOTTEST VS COOLEST):", "Hottest cell climbs to **43.96 °C** and is held there; the "
                                                         "coolest falls back to 38.78 °C at the end."),
                    ("CHARGE CURRENT:", "**44.1 A** (1C) until ≈ 14 min, then derated to **15.3 A** until the CV "
                                        "taper at 112 min."),
                    ("END-OF-CHARGE HEAT MAP:", "Centre cells run hottest; **C059** peaks at 43.48 °C at "
                                                "124.5 min.")]
        else:
            data = CategoryChartData()
            data.categories = ["Cells", "Enclosure", "Air"]
            data.add_series("Heat (Wh)", (8.749, 0.026, 38.096))
            gf = s.shapes.add_chart(XL_CHART_TYPE.DOUGHNUT, In(LM), In(cy), In(cw), In(chh), data)
            ch = gf.chart
            chart_frame(ch, legend=True, size=7.5)
            ch.legend.position = core.XL_LEGEND_POSITION.RIGHT
            for i, col in enumerate(("E53935", OB, TB)):
                point_fill(ch.plots[0].series[0].points[i], col)
            gf.name = "Chart option A heat split"
            data = CategoryChartData(number_format='+0"%";"−"0"%"')
            data.categories = ["Charge", "Mass", "Peak", "Energy", "Voltage"]
            data.add_series("Option A margin", (9, 28, 22, 4, 36))
            gf = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, In(LM + cw + 0.08), In(cy), In(cw), In(chh), data)
            ch = gf.chart
            chart_frame(ch, size=7.5)
            quiet_axes(ch, grid=False, vmin=0, vmax=45, cat_size=7.5)
            series_fill(ch.plots[0].series[0], S_A)
            ch.plots[0].gap_width = 50
            data_labels(ch.plots[0], None, size=7.5).number_format_is_linked = True
            gf.name = "Chart option A margins"
            data = CategoryChartData()
            data.categories = ["Fan OK", "Fan fails", "Limit"]
            data.add_series("Charge min", (82.0, 120.2, 90.0))
            gf = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, In(LM + 2 * (cw + 0.08)), In(cy), In(cw), In(chh),
                                    data)
            ch = gf.chart
            chart_frame(ch, size=7.5)
            quiet_axes(ch, grid=False, vmin=0, vmax=140, cat_size=7.5)
            ch.plots[0].vary_by_categories = False
            series_fill(ch.plots[0].series[0], S_A)
            point_fill(ch.plots[0].series[0].points[1], "E53935")
            point_fill(ch.plots[0].series[0].points[2], "9AA9B8")
            ch.plots[0].gap_width = 50
            data_labels(ch.plots[0], "0.0", size=7.5)
            gf.name = "Chart fan failure"
            caps = [("WHERE THE HEAT WENT:", "Forced air carries off **81%** (38.1 of 46.9 Wh); only 8.7 Wh stays in "
                                             "the cells."),
                    ("MARGIN TO EACH LIMIT:", "Positive on **all five**; tightest is usable energy (**+4%**), then "
                                              "charge time (+9%)."),
                    ("FAN-FAILURE STRESS TEST:", "Fan stops at 15 min → **120.2 min** charge: fan reliability "
                                                 "becomes a requirement.")]
        ty = cy + chh + 0.04
        for k, (t, c) in enumerate(caps):
            text(s, LM + k * (cw + 0.08), ty, cw, y + rh - ty, [P(B(t, size=8.3, color=HO), align="c", after=1),
                                                                mp(c, size=8, align="c")], {"size": 8},
                 name=f"Caption {t[:20]}")
        connector(s, LM + 3 * cw + 0.3, y + 0.1, LM + 3 * cw + 0.3, y + rh - 0.1, color=TABTXT, width=1.0,
                  tail=False, name="Bracket")
        # pass / fail
        px = LM + 3 * cw + 0.5
        pw = 4.35 + (RM - LM - 3 * cw - 0.5 - 4.35)
        box(s, px - 0.06, y, RM - px + 0.06, rh, fill="FFFCEF", line=OB, dash=True, line_w=1.25, radius=0.08,
            name="Pass fail frame")
        text(s, px, y + 0.03, RM - px, 0.32, [P(B("PASS", size=14, color=HG), B(" / ", size=14, color=TABTXT),
                                                B("FAIL", size=14, color=HR), B(" CRITERIA", size=14, color=TABTXT),
                                                align="c")], name="Pass fail title")
        rows = [[("Charge time", "124.5 min", "≤ 90 min", False), ("Peak cell temp.", "43.96 °C", "≤ 55 °C", True),
                 ("Module mass", "10.39 kg", "≤ 15 kg", True), ("Usable energy", "1,873 Wh", "≥ 1,800 Wh", True),
                 ("Nominal voltage", "47.2 V", "45–51 V", True)],
                [("Charge time", "82.0 min", "≤ 90 min", True), ("Peak cell temp.", "43.09 °C", "≤ 55 °C", True),
                 ("Module mass", "10.87 kg", "≤ 15 kg", True), ("Usable energy", "1,873 Wh", "≥ 1,800 Wh", True),
                 ("Nominal voltage", "47.2 V", "45–51 V", True)]][row]
        pass_table(s, px + 0.06, y + 0.38, RM - px - 0.12, rows, f"Pass fail {label}")
        obs = [["Cells **peak at 43.96 °C**, 11 °C under the limit", "**Spread 4.70 °C** across 117 cells",
                "Energy accepted **1,971.3 Wh**; 18.3 Wh of heat to air"],
               ["Charges **34% faster** than the Baseline", "**+0.48 kg** and **+3.7%** cost for the fan",
                "Energy accepted **1,983.6 Wh**; spread 6.15 °C"]][row]
        oy = y + 0.38 + 0.27 * 6 + 0.06
        text(s, px + 0.06, oy, RM - px - 0.12, y + rh - oy - 0.3,
             [P(B("OBSERVATIONS", size=10, color=HO), align="c", after=1)] + [mb(o, size=8.5, after=0.5) for o in obs],
             {"size": 8.5}, name=f"Observations {label}")
        verdict = ["FAIL · CHARGE TIME", "PASS · ALL 5 LIMITS"][row]
        text(s, px + 0.06, y + rh - 0.3, RM - px - 0.12, 0.26,
             [P(B("RESULT : ", size=11, color=NAVY), B(verdict, size=11, color=FAIL if row == 0 else HG))],
             anchor="m", name=f"Result {label}")
        _ = pw


def s_robustness(d: W1Deck) -> None:
    f = core.robustness_facts()
    o, ds = f["o"], f["ds"]
    v = o["variationPct"]
    keys = ["baseline", "option-a", "option-b"]
    names = {"baseline": "Baseline", "option-a": "Option A", "option-b": "Option B"}
    s = d.page("Robustness & interface checks", "RESULTS",
               sub=red_sub("Does the pick survive ~~cell-to-cell variation~~, ~~end-of-life cells~~ and the platform's "
                           "~~cross-subsystem checks~~?"),
               notes=f"{o['seeds']} seeded runs per design at ±{v:g}% cell resistance and capacity, one end-of-life run "
                     "per design (80% capacity, 1.5× resistance, same charger current), and the four new preflight "
                     "interface checks. Numbers come from docs/robustness/results_robustness.json.")
    y0 = 1.02
    lw = 7.55
    text(s, LM, y0, 5.6, 0.42, [P(B(f"CELL VARIATION (±{v:g}% R & CAPACITY, {o['seeds']} SEEDS) :", size=13,
                                     color="7A3E00"))], fill="FFE599", radius=0.12, anchor="m",
         inset=(0.15, 0, 0.1, 0), name="Variation label")
    rows = [["Design", "Peak °C p95", "Spread °C p95", "Charge min p50 / p95", "Probe gap °C p95", "Pass rate"]]
    for k in keys:
        var = ds[k]["variation"]
        rows.append([names[k], f"{var['peakC']['p95']:.2f}", f"{var['spreadC']['p95']:.2f}",
                     f"{var['chargeMin']['median']:.1f} / {var['chargeMin']['p95']:.1f}",
                     f"{var['probeGapC']['p95']:.2f}", f"{var['passRate']:.0%}"])
    styles = {(j, 5): dict(font="Poppins", bold=True, color=PASS if ds[k]["variation"]["passRate"] == 1 else FAIL)
              for j, k in enumerate(keys, start=1)}
    widths = [1.25, 1.1, 1.2, 1.7, 1.25, lw - 6.5]
    _, ys = atable(s, LM, y0 + 0.52, widths, [0.32, 0.3, 0.3, 0.3], rows, size=9, styles=styles,
                   align=["l"] + ["c"] * 5, name="Variation table")
    cy = ys[-1] + 0.14
    ch_h = 2.25
    box(s, LM, cy, lw, ch_h, fill=WHITE, line="5B7DB1", line_w=1.0, dash=True, radius=0.08, name="Chart frame robust")
    data = CategoryChartData(number_format="0.0")
    data.categories = [names[k] for k in keys]
    data.add_series("New cells", [ds[k]["nominal"]["chargeMin"] for k in keys])
    data.add_series(f"±{v:g}% worst 5%", [ds[k]["variation"]["chargeMin"]["p95"] for k in keys])
    data.add_series("End of life", [ds[k]["endOfLife"]["chargeMin"] for k in keys])
    gf = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, In(LM + 0.05), In(cy + 0.04), In(lw - 0.1),
                            In(ch_h - 0.08), data)
    gf.name = "Chart charge time robustness"
    ch = gf.chart
    chart_frame(ch, legend=True, size=8)
    quiet_axes(ch, grid=True, vmin=0, vmax=140, unit=30, cat_size=8.5)
    plot = ch.plots[0]
    plot.gap_width = 55
    for ser, col in zip(plot.series, (TB, OB, "8A9AA0")):
        series_fill(ser, col)
    data_labels(plot, "0", size=8)
    a = ds["option-a"]["variation"]
    text(s, LM, cy + ch_h + 0.04, lw, 0.62,
         [P(B("CHARGE TIME (MIN) · NEW / VARIATION / END OF LIFE · LIMIT 90:", size=9, color=HO), align="c", after=1),
          mp(f"Option A passes **{a['passRate']:.0%}** of variation runs (worst **{a['chargeMin']['max']:.1f} min**); "
             f"the Baseline fails charge time in **every** run.", size=8.5, align="c")],
         {"size": 8.5}, name="Robust chart caption")
    ky = cy + ch_h + 0.72
    peak_dev = max(abs(r["peakC"] - ds[k]["nominal"]["peakC"]) for k in keys for r in ds[k]["variation"]["runs"])
    otext(s, LM, ky, lw, BOT - ky,
          [P(B("KEY FINDINGS", size=10.5, color=HR), align="c", after=2),
           mb(f"**Variation barely moves the peak** (at most {peak_dev:.2f} °C): the BMS holds it under 45 °C; the "
              "cost appears as **longer charging** instead.", size=8.8),
           mb(f"**End of life:** every design still charges safely, but usable energy falls to about "
              f"**{ds['option-a']['endOfLife']['usableWh']:,.0f} Wh**, below the 1,800 Wh requirement.", size=8.8)],
          line=HR, fill="FDEDEC", name="Robust findings")
    vdash(s, LM + lw + 0.12, y0, BOT)
    rx = LM + lw + 0.3
    rw = RM - rx
    heading(s, rx, y0, rw, "END OF LIFE (80% CAPACITY · 1.5× R)", color=HO, size=12)
    rows = [["Design", "Peak °C", "Charge min", "Usable Wh", "≥ 1,800"]]
    for k in keys:
        e = ds[k]["endOfLife"]
        rows.append([names[k], f"{e['peakC']:.2f}", f"{e['chargeMin']:.1f}", f"{e['usableWh']:,.0f}",
                     "yes" if e["energyOk"] else "no"])
    styles = {(j, 4): dict(font="Poppins", bold=True, color=PASS if ds[k]["endOfLife"]["energyOk"] else FAIL)
              for j, k in enumerate(keys, start=1)}
    _, ys2 = atable(s, rx, y0 + 0.36, [1.15, 0.85, 1.0, 1.0, rw - 4.0], [0.3, 0.28, 0.28, 0.28], rows, size=9,
                    styles=styles, align=["l"] + ["c"] * 4, name="EOL table")
    sy = ys2[-1] + 0.1
    text(s, rx, sy, rw, 0.5, [mp(f"13S NMC designs: holding 1,800 Wh at end of life needs **{f['need_p']}P instead of 9P**: "
                                 f"+{f['extra_cells']} cells, ≈ +{f['extra_kg']:.1f} kg of cells.", size=9,
                                 align="c")],
         fill="FFF0BF", line=OB, line_w=1.25, radius=0.05, anchor="m", name="EOL sizing")
    hy = sy + 0.62
    heading(s, rx, hy, rw, "INTERFACE CHECKS (NEW IN PREFLIGHT)", color=HB, size=12)
    gap_a = ds["option-a"]["variation"]["probeGapC"]["p95"]
    checks = [("PASS", "Protocol current vs cell rating", "4.90 A asked per NMC cell = its 4.9 A rating."),
              ("PASS", "Start conditions vs cell window", "35 °C inside the 0–45 °C charge window."),
              ("WARN", "Requirement vs cell limit", "Project allows 55 °C; cells allow 45 °C; the controller enforces "
                                                    "45 °C."),
              ("WARN", "Probe coverage", f"2 probes, 2 of 13 series groups; hottest cell up to {gap_a:.1f} °C above "
                                         "the hottest probe.")]
    rh = (BOT - hy - 0.4) / len(checks)
    for k, (st, title, detail) in enumerate(checks):
        y = hy + 0.38 + k * rh
        status(s, rx, y + (rh - 0.06 - 0.32) / 2, 1.2, 0.32, st, size=8.5)
        otext(s, rx + 1.3, y, rw - 1.3, rh - 0.06, [P(B(title, size=9, color=NAVY)), mp(detail, size=8.5)],
              anchor="m", inset=(0.08, 0.02, 0.06, 0.02), name=f"Check {title[:20]}")


def s_comparison(d: W1Deck) -> None:
    s = d.page("Comparison of design results", "RESULTS",
               notes="Cross-design comparison: margins, heat balance, charge time and temperatures; the comparison "
                     "table with a grade per design; key findings; system summary.")
    y0 = 0.74
    lw = 7.55
    text(s, LM, y0, 4.2, 0.46, [P(B("CROSS-DESIGN COMPARISON :", size=15, color="7A3E00"))], fill="FFE599",
         radius=0.12, anchor="m", inset=(0.15, 0, 0.1, 0), name="Cross label")
    cw, chh = (lw - 0.2) / 2, 1.78
    charts = []
    # 1 margins
    data = CategoryChartData(number_format='+0"%";"−"0"%";0"%"')
    data.categories = ["Charge", "Mass", "Peak", "Energy", "Voltage"]
    for nm, v in (("Baseline", (-38, 31, 20, 4, 36)), ("Option A", (9, 28, 22, 4, 36)),
                  ("Option B", (39, -42, 25, 3, 50))):
        data.add_series(nm, v)
    charts.append(("MARGIN TO EACH LIMIT (%):", data, XL_CHART_TYPE.COLUMN_CLUSTERED,
                   "Only **Option A** is positive on all five; the Baseline is **−38%** on charge time, Option B "
                   "**−42%** on mass."))
    data = CategoryChartData()
    data.categories = ["Baseline", "Option A", "Option B"]
    data.add_series("Cells", (16.147, 8.749, 27.212))
    data.add_series("Enclosure", (0.217, 0.026, 0.346))
    data.add_series("Air", (18.281, 38.096, 6.679))
    charts.append(("WHERE EACH DESIGN'S HEAT WENT (Wh):", data, XL_CHART_TYPE.COLUMN_STACKED,
                   "Forced air removes **81%** of Option A's heat; Option B's heavier pack **stores 79%** in its "
                   "cells."))
    data = CategoryChartData()
    data.categories = ["Baseline", "Option A", "Option B"]
    data.add_series("Charge min", (124.5, 82.0, 55.0))
    charts.append(("CHARGE TIME (MIN), LIMIT 90:", data, XL_CHART_TYPE.COLUMN_CLUSTERED,
                   "Option B charges fastest (**55.0 min**) but weighs **21.26 kg**; Option A is the only fast **and** "
                   "light design."))
    data = CategoryChartData()
    data.categories = ["Baseline", "Option A", "Option B"]
    data.add_series("Peak °C", (43.96, 43.09, 40.98))
    data.add_series("Spread °C", (4.70, 6.15, 1.52))
    charts.append(("PEAK AND SPREAD (°C):", data, XL_CHART_TYPE.COLUMN_CLUSTERED,
                   "All peaks sit **under 44 °C**; airflow gives Option A the widest spread (**6.15 °C**), LFP the "
                   "tightest (1.52 °C)."))
    for k, (cap, data, kind, txt) in enumerate(charts):
        x = LM + (k % 2) * (cw + 0.2)
        y = y0 + 0.56 + (k // 2) * (chh + 0.86)
        box(s, x, y, cw, chh, fill=WHITE, line="5B7DB1", line_w=1.0, dash=True, radius=0.08, name=f"Chart frame {k}")
        gf = s.shapes.add_chart(kind, In(x + 0.05), In(y + 0.04), In(cw - 0.1), In(chh - 0.08), data)
        ch = gf.chart
        multi = len(list(data._series)) > 1 if hasattr(data, "_series") else True
        chart_frame(ch, legend=k in (0, 1, 3), size=7.5)
        plot = ch.plots[0]
        plot.gap_width = 55
        if k == 0:
            quiet_axes(ch, grid=True, vmin=-60, vmax=60, unit=20, cat_size=7.5)
            ch.category_axis.tick_label_position = XL_TICK_LABEL_POSITION.LOW
            for ser, col in zip(plot.series, (S_BASE, S_A, S_B)):
                series_fill(ser, col)
                ser.invert_if_negative = False
        elif k == 1:
            quiet_axes(ch, grid=True, vmin=0, vmax=50, unit=10, cat_size=7.5)
            plot.overlap = 100
            for ser, col in zip(plot.series, ("E53935", OB, TB)):
                series_fill(ser, col)
            data_labels(plot, "0.0", XL_LABEL_POSITION.CENTER, color=WHITE, size=7.5)
            plot.series[1].data_labels.show_value = False
        elif k == 2:
            quiet_axes(ch, grid=False, vmin=0, vmax=150, cat_size=7.5)
            plot.vary_by_categories = False
            series_fill(plot.series[0], S_A)
            point_fill(plot.series[0].points[0], S_BASE)
            point_fill(plot.series[0].points[2], S_B)
            data_labels(plot, "0.0", size=7.5)
        else:
            quiet_axes(ch, grid=False, vmin=0, vmax=50, cat_size=7.5)
            series_fill(plot.series[0], "E53935")
            series_fill(plot.series[1], TB)
            data_labels(plot, "0.0", size=7.5)
        gf.name = f"Chart {cap[:30]}"
        _ = multi
        text(s, x, y + chh + 0.03, cw, 0.8, [P(B(cap, size=9, color=HO), align="c", after=1), mp(txt, size=8.5,
                                                                                                 align="c")],
             {"size": 8.5}, name=f"Chart caption {k}")
    sy = y0 + 0.56 + 2 * (chh + 0.86) - 0.02
    text(s, LM, sy, 1.85, BOT - sy, [P(B("SYSTEM SUMMARY :", size=12, color="7A3E00"))], anchor="m",
         name="Summary label")
    pills = [("DESIGNS", "3 COMPARED"), ("SOLVE", "≤ 0.36 s"), ("TESTS", "69 + 12"), ("CELLS", "117–195")]
    pw_ = (lw - 1.95 - 3 * 0.12) / 4
    for k, (a, b) in enumerate(pills):
        text(s, LM + 1.95 + k * (pw_ + 0.12), sy + 0.02, pw_, BOT - sy - 0.04,
             [P(B(a, size=9, color="7A3E00"), align="c"), P(B(b, size=9, color="7A3E00"), align="c")],
             fill="FDE2DE", line="F4B6AE", radius=0.08, anchor="m", name=f"Summary pill {a}")
    vdash(s, LM + lw + 0.12, y0, BOT)
    rx = LM + lw + 0.3
    rw = RM - rx
    box(s, rx, y0, rw, 3.72, fill=WHITE, line=OB, line_w=1.5, radius=0.08, name="Comparison table frame")
    text(s, rx, y0 + 0.08, rw, 0.4, [P(B("COMPARISON TABLE", size=16, color=HB), align="c")], name="Comparison title")
    rows = [["Metric", "Baseline", "Option A", "Option B"],
            ["Usable energy (Wh)", "1,873", "1,873", "1,853"], ["Peak cell (°C)", "43.96", "43.09", "40.98"],
            ["Spread (°C)", "4.70", "6.15", "1.52"], ["Charge time (min)", "124.5", "82.0", "55.0"],
            ["Mass (kg)", "10.39", "10.87", "21.26"], ["Volume (L)", "5.65", "5.65", "12.91"],
            ["BOM (CU)", "136.2", "141.2", "139.2"], ["Energy in (Wh)", "1,971.3", "1,983.6", "1,944.3"],
            ["GRADE", "FAIL", "PASS", "FAIL"]]
    styles = {(j, 0): dict(font="Poppins", bold=True) for j in range(1, 10)}
    for i, ok in ((1, False), (2, True), (3, False)):
        styles[(9, i)] = dict(font="Poppins", bold=True, color=PASS if ok else FAIL, size=10)
    styles[(4, 1)] = dict(font="Poppins", bold=True, color=FAIL)
    styles[(5, 3)] = dict(font="Poppins", bold=True, color=FAIL)
    atable(s, rx + 0.12, y0 + 0.52, [1.7, (rw - 1.94) / 3, (rw - 1.94) / 3, (rw - 1.94) / 3], [0.29] + [0.285] * 9,
           rows, size=9.5, name="Comparison table", align=["l", "c", "c", "c"], styles=styles, head_size=10)
    ky = y0 + 3.86
    box(s, rx, ky, rw, BOT - ky, fill=WHITE, line=HR, line_w=1.5, radius=0.08, name="Key findings frame")
    text(s, rx, ky + 0.05, rw, 0.36, [P(B("KEY FINDINGS", size=16, color=HB), align="c")], name="Key findings title")
    text(s, rx + 0.15, ky + 0.42, rw - 0.3, BOT - ky - 0.48,
         [mb("~~Only Option A passes all five limits: 82.0 min, 10.87 kg~~", size=9.5, bcolor=HR),
          mb("Baseline fails on **charge time** (124.5 min): BMS derating, not heat", size=9.5),
          mb("Option B fails on **mass** (21.26 kg) despite the fastest charge", size=9.5),
          mb("The fan costs **+5.0 CU (+3.7%)** and **+0.48 kg**", size=9.5),
          mb("Energy books close within **0.47 Wh** for every design", size=9.5),
          mb("Round-1 maths was wrong on the binding limit and on cost (**0.90× → 1.02×**)", size=9.5)],
         {"size": 9.5}, name="Key findings")


def s_constraints(d: W1Deck) -> None:
    s = d.page("System constraints & engineering mitigation strategy", "CONSTRAINTS & ROADMAP",
               notes="Every known limitation with its severity, mitigation and status; an impact heat-map (team "
                     "assessment, to confirm) and the share of constraints already handled.")
    y0 = 0.74
    lw = 3.55
    heading(s, LM, y0, lw, "IMPACT HEAT-MAP", size=14)
    tag(s, LM + 0.55, y0 + 0.32, "TEAM ASSESSMENT · TO CONFIRM")
    ids = ["TC-1 Convection h", "TC-2 Fixed resistance", "TC-3 Fan failure", "TC-4 Cell variation",
           "TC-5 Airflow axis", "OC-1 Estimate vs validated", "OC-2 No ageing model"]
    scores = [(4, 3, 2), (3, 2, 2), (3, 4, 2), (3, 3, 2), (3, 2, 1), (2, 4, 3), (3, 3, 4)]
    lab_w = 1.42
    gx = LM + lab_w
    cwid = (lw - lab_w - 0.3) / 3
    rh = 0.42
    gy = y0 + 0.62
    cols = {1: "63BE7B", 2: "C9DE84", 3: "F6D46A", 4: "F3A35C", 5: "E8664A"}
    for j, (lab, sc) in enumerate(zip(ids, scores)):
        y = gy + j * rh
        text(s, LM, y, lab_w - 0.05, rh, [P(R(lab, size=7.5), align="r")], anchor="m", name=f"Heat row {lab}")
        for i, v in enumerate(sc):
            text(s, gx + i * cwid, y, cwid, rh, [P(B(str(v), size=10, color=NAVY), align="c")], fill=cols[v],
                 line=WHITE, line_w=0.75, anchor="m", name=f"Heat cell {lab} {i}", chk=False)
    connector(s, gx, gy + 5 * rh, gx + 3 * cwid, gy + 5 * rh, color=NAVY, width=2.0, tail=False, name="TC OC split")
    for i, lab in enumerate(("Accuracy", "Safety", "Scalability")):
        text(s, gx + i * cwid - 0.05, gy + 7 * rh + 0.02, cwid + 0.1, 0.24, [P(B(lab, size=8.5), align="c")],
             name=f"Heat col {lab}", chk=False)
    leg = box(s, gx + 3 * cwid + 0.1, gy, 0.12, 7 * rh, fill="E8664A", name="Heat legend")
    gradient(leg, [(0, "E8664A"), (0.5, "F6D46A"), (1, "63BE7B")], angle=90)
    for v in (5, 3, 1):
        text(s, gx + 3 * cwid + 0.06, gy + (5 - v) / 4 * 7 * rh - 0.1 + (0.1 if v == 5 else -0.1 if v == 1 else 0),
             0.22, 0.2, [P(R(f"–{v}", size=7), align="l")], name=f"Legend {v}", chk=False)
    by = gy + 7 * rh + 0.36
    heading(s, LM, by, lw, "RISK PRIORITIZATION BASIS", color=HB, size=12)
    otext(s, LM, by + 0.32, lw, BOT - by - 0.32,
          [mb("**Effect on the recommendation** (could it flip?)", size=9),
           mb("**Accuracy sensitivity** of the result", size=9), mb("**Safety** if the model is wrong", size=9),
           mb("**Scalability** to more cells and products", size=9), mb("**Effort** to close with a bench test",
                                                                        size=9)], name="Prioritization box")
    vdash(s, LM + lw + 0.12, y0, BOT)
    # centre list
    cx = LM + lw + 0.27
    cw = 6.3
    text(s, cx, y0, cw, 0.36, [P(B("ID", size=10, color=WHITE), align="l")], fill="12305F", anchor="m",
         inset=(0.25, 0, 0, 0), name="List header bar")
    for t, x0, w in (("CONSTRAINT", cx + 0.95, 2.05), ("ENGINEERING MITIGATION", cx + 3.0, 2.0),
                     ("STATUS", cx + 5.0, 1.3)):
        text(s, x0, y0, w, 0.36, [P(B(t, size=10, color=WHITE), align="c")], anchor="m", name=f"List head {t}")
    items = [("TC-1", "HIGH", "Convection h uncalibrated (7 / 35 W/m²K)", "Editable h; ambient × C-rate sweep; bench "
                                                                        "calibration next", "PARTIAL"),
             ("TC-2", "MEDIUM", "Resistance fixed over T and SOC", "Measured resistance map on the bench", "FUTURE"),
             ("TC-3", "HIGH", "Fan failure in Option A", "Scheduled fan-failure scenario: 120.2 min charge",
              "IMPLEMENTED"),
             ("TC-4", "MEDIUM", "Cell-to-cell variation", "Seeded ±4% resistance and capacity spread", "IMPLEMENTED"),
             ("TC-5", "LOW", "Airflow direction assumed", "Editable flow axis in the scenario", "IMPLEMENTED"),
             ("OC-1", "HIGH", "Estimates mistaken for validated results", "Validation panel, source categories, "
                                                                        "'uncalibrated' labels", "IMPLEMENTED"),
             ("OC-2", "MEDIUM", "No ageing model", "Temperature-exposure index; SOH from cycling data later",
              "FUTURE")]
    ly = y0 + 0.46
    fh = BOT - ly
    box(s, cx, ly - 0.04, cw, fh + 0.04, fill="CFE2F3", radius=0.08, name="List backdrop")
    ih = (fh - 0.08 - 6 * 0.07) / 7
    sev = {"HIGH": ("FDECEC", FAIL), "MEDIUM": ("FFF4D6", WARN), "LOW": ("EAF7E4", PASS)}
    for k, (cid, sv, con, mit, stt) in enumerate(items):
        y = ly + 0.04 + k * (ih + 0.07)
        box(s, cx + 0.08, y, cw - 0.16, ih, fill=WHITE, line=NAVY, line_w=1.0, dash=True, radius=0.08,
            name=f"Item frame {cid}")
        text(s, cx + 0.16, y + 0.05, 0.72, ih * 0.5 - 0.04, [P(B(cid, size=10.5, color=WHITE), align="c")],
             fill="12305F", radius=0.04, anchor="m", name=f"ID {cid}", chk=False)
        f, c = sev[sv]
        text(s, cx + 0.2, y + ih * 0.5 + 0.03, 0.64, ih * 0.5 - 0.09, [P(B(sv, size=7.5, color=c), align="c")],
             fill=f, line=c, line_w=0.75, radius=0.04, anchor="m", name=f"Severity {cid}", chk=False)
        text(s, cx + 0.95, y + 0.02, 2.05, ih - 0.04, [P(B(con, size=8.5), align="c")], anchor="m",
             name=f"Constraint {cid}")
        text(s, cx + 3.0, y + 0.02, 2.0, ih - 0.04, [P(B(mit, size=8.3), align="c")], anchor="m",
             name=f"Mitigation {cid}")
        status(s, cx + 5.07, y + (ih - 0.34) / 2, 1.1, 0.34, stt, size=8.5)
    vdash(s, cx + cw + 0.12, y0, BOT)
    # right: donut + quote
    rx = cx + cw + 0.27
    rw = RM - rx
    heading(s, rx, y0, rw, "STATUS", size=16)
    data = CategoryChartData()
    data.categories = ["Implemented", "Partial", "Future"]
    data.add_series("Constraints", (4, 1, 2))
    dh = 2.2
    gf = s.shapes.add_chart(XL_CHART_TYPE.DOUGHNUT, In(rx), In(y0 + 0.38), In(rw), In(dh), data)
    ch = gf.chart
    chart_frame(ch, legend=False, size=8)
    for i, col in enumerate(("6CC04A", OB, "D7263D")):
        point_fill(ch.plots[0].series[0].points[i], col)
    data_labels(ch.plots[0], None, XL_LABEL_POSITION.OUTSIDE_END if False else XL_LABEL_POSITION.BEST_FIT, size=8)
    ch.plots[0].data_labels.show_category_name = True
    ch.plots[0].data_labels.show_value = False
    ch.plots[0].data_labels.show_percentage = True
    gf.name = "Chart constraint status"
    text(s, rx + rw / 2 - 0.62, y0 + 0.38 + dh / 2 - 0.3, 1.24, 0.6,
         [P(B("71%", size=20, color=HG), align="c"), P(B("ADDRESSED", size=7.5, color=NAVY), align="c")],
         anchor="m", name="Donut centre", chk=False)
    qy = y0 + 0.38 + dh + 0.12
    hdash(s, rx, RM, qy - 0.06)
    otext(s, rx, qy, rw, 1.62,
          [P(B("COUNT", size=11, color=HB), align="c", after=2),
           mp("**4** implemented · **1** partial · **2** future", size=9.5, align="c", after=2),
           mp("Implemented + partial = **5 of 7 (71%)**", size=9.5, align="c", after=2),
           mp("Both **future** items need **bench data**", size=9.5, align="c")], line="9FC5E8", name="Count box")
    text(s, rx, qy + 1.75, rw, BOT - qy - 1.75,
         [P(B("“Every known limit is either handled in the model or labelled on screen as uncalibrated.”", size=12,
              color=HG, italic=True), align="c")], anchor="m", name="Green quote")


def s_edge(d: W1Deck) -> None:
    s = d.page("Competitive edge & positioning", "CONSTRAINTS & ROADMAP",
               sub=red_sub("VoltTwin sits between a ~~spreadsheet~~ and ~~commercial multiphysics~~: fast and free like",
                           "the first, coupled like the second, and auditable by design."),
               notes="Radar and capability matrix are our reading of public documentation (team assessment, to "
                     "confirm). Where we are behind is stated plainly.")
    y0 = 1.14
    lw = 4.75
    heading(s, LM, y0, lw, "COVERAGE OUT OF 5", size=13.5)
    tag(s, LM + (lw - 2.3) / 2, y0 + 0.32, "TEAM ASSESSMENT · TO CONFIRM")
    data = CategoryChartData()
    data.categories = ["Speed", "Coupling", "Per-cell detail", "Traceability", "Low cost", "Easy to learn"]
    tools = [("Spreadsheet", (5, 1, 1, 1, 5, 5), "9AA9B8", 1.25), ("Commercial", (2, 5, 5, 3, 1, 2), "5B6F94", 1.25),
             ("PyBaMM", (3, 3, 2, 2, 5, 2), OB, 1.5), ("VoltTwin", (5, 4, 4, 5, 5, 4), TB, 2.75)]
    for nm, v, _, _ in tools:
        data.add_series(nm, v)
    gf = s.shapes.add_chart(XL_CHART_TYPE.RADAR_MARKERS, In(LM), In(y0 + 0.6), In(lw), In(3.5), data)
    ch = gf.chart
    chart_frame(ch, legend=True, size=8.5)
    va = ch.value_axis
    va.minimum_scale, va.maximum_scale, va.major_unit = 0, 5, 1
    va.tick_label_position = XL_TICK_LABEL_POSITION.NONE
    va.major_gridlines.format.line.color.rgb = rgb("D9D9D9")
    for ser, (_, _, col, wd) in zip(ch.plots[0].series, tools):
        ser.format.line.color.rgb = rgb(col)
        ser.format.line.width = Pt(wd)
        ser.smooth = False
        ser.marker.style = XL_MARKER_STYLE.CIRCLE
        ser.marker.size = 5
        ser.marker.format.fill.solid()
        ser.marker.format.fill.fore_color.rgb = rgb(col)
    gf.name = "Chart coverage radar"
    py = y0 + 4.2
    para_box(s, LM, py, lw, BOT - py, "Where we are behind:",
             ["**Electrochemistry** is a PyBaMM reference cell, not every cell in the module",
              "**No bench calibration** yet: h and R are assumptions",
              "**No ageing** model beyond an exposure index"], title_color=HR, size=9.2)
    vdash(s, LM + lw + 0.12, y0, BOT)
    rx = LM + lw + 0.27
    rw = RM - rx
    heading(s, rx, y0, rw, "CAPABILITY MATRIX", size=13.5)
    caps = [("Per-cell current and temperature across a module", (0, 1, 0.5, 1)),
            ("BMS derating and CC–CV inside the simulation", (0, 1, 0.5, 1)),
            ("3D layout edits rebuild the thermal network", (0, 0.5, 0, 1)),
            ("Requirement check that keeps failed designs visible", (0.5, 0.5, 0, 1)),
            ("Run ID, hashes and source ledger in exports", (0, 0.5, 0, 1)),
            ("Runs locally with no paid licence", (1, 0, 1, 1)),
            ("Seconds per full charge solve", (1, 0, 0.5, 1)),
            ("Electrochemical cell fidelity", (0, 1, 1, 0.5)),
            ("Calibrated against hardware", (0, 1, 0.5, 0))]
    glyph = {1: ("✓", PASS), 0.5: ("◐", WARN), 0: ("✕", FAIL)}
    rows = [["CAPABILITY", "SPREADSHEET", "COMMERCIAL", "PyBaMM", "VOLTTWIN"]]
    styles = {}
    for j, (c, lv) in enumerate(caps, start=1):
        rows.append([c] + [glyph[v][0] for v in lv])
        for i, v in enumerate(lv, start=1):
            styles[(j, i)] = dict(font="Inter", bold=True, size=13, color=glyph[v][1])
    fills = {(j, 4): "E3F1FD" for j in range(1, len(caps) + 1)}
    cw = (rw - 3.6) / 4
    atable(s, rx, y0 + 0.34, [3.6, cw, cw, cw, cw], [0.3] + [0.34] * len(caps), rows, size=9, name="Capability table",
           align=["l", "c", "c", "c", "c"], styles=styles, fills=fills, head_size=9)
    ly = y0 + 0.34 + 0.3 + 0.34 * len(caps) + 0.08
    text(s, rx, ly, rw, 0.26, [P(B("✓ ", size=10, color=PASS), R("built in     ", size=9),
                                 B("◐ ", size=10, color=WARN), R("partial or add-on     ", size=9),
                                 B("✕ ", size=10, color=FAIL), R("not available", size=9), align="c")],
         name="Matrix legend")
    by = ly + 0.36
    bw = (rw - 0.3) / 3
    blocks = [("OUR POSITION", HB, ["**Pack-level coupling** at spreadsheet speed", "**Auditable** by design"]),
              ("WHO GAINS", HG, ["Pack engineers **choosing cells and cooling**", "Students and labs, **no licence**"]),
              ("WHAT WE ADD NEXT", HO, ["**Bench calibration** of h and R", "Resistance that varies with **T and SOC**"])]
    for k, (t, col, pts) in enumerate(blocks):
        para_box(s, rx + k * (bw + 0.15), by, bw, BOT - by, t, pts, title_color=col, size=9)


def s_roadmap(d: W1Deck) -> None:
    s = d.page("Phased roadmap & impact", "CONSTRAINTS & ROADMAP",
               notes="How we proceed (phases 1–5), the cost model and its justification, value for the engineer, the "
                     "recommendation, who it is for, the business model (to confirm) and the safety position.")
    y0 = 0.74
    lw = 4.5
    heading(s, LM, y0, lw, "HOW WILL WE PROCEED ?", size=15)
    phases = [("PHASE 1 :", "WORKING TWIN", ["Per-cell electro-thermal model", "BMS in the loop, 3 designs",
                                              "Traceability + exports"], True),
              ("PHASE 2 :", "BENCH CALIBRATION", ["Low-energy module on the bench", "Fit R, heat capacity and h",
                                                   "Compare predicted vs measured"], False),
              ("PHASE 3 :", "DEEPER PHYSICS", ["R(T, SOC), entropic heat", "Busbar and interconnect losses",
                                                "Ageing from cycling data"], False),
              ("PHASE 4 :", "TEAM PLATFORM", ["Hosted multi-user workspace", "Shared cell library",
                                               "Requirement import, CAD export"], False),
              ("PHASE 5 :", "PILOT", ["One two-wheeler or solar team", "Measure prototype iterations saved",
                                      "Publish the method"], False)]
    py = y0 + 0.42
    ph = (BOT - py - 4 * 0.12) / 5
    connector(s, LM + 0.12, py + 0.2, LM + 0.12, py + 4 * (ph + 0.12) + ph / 2, color=NAVY, width=1.25, tail=False,
              name="Timeline")
    for k, (p, t, pts, done) in enumerate(phases):
        y = py + k * (ph + 0.12)
        box(s, LM + 0.04, y + ph / 2 - 0.08, 0.16, 0.16, fill=WHITE, line=NAVY, line_w=1.5, shape=MSO_SHAPE.OVAL,
            name=f"Node {k + 1}")
        connector(s, LM + 0.2, y + ph / 2, LM + 0.42, y + ph / 2, color=NAVY, width=1.25, tail=False, name="Node link")
        box(s, LM + 0.42, y, lw - 0.42, ph, fill="FFF6D9", line=OB, line_w=1.5, radius=0.08, name=f"Phase {k + 1}")
        text(s, LM + 0.52, y + ph / 2 - 0.22, 1.05, 0.44, [P(B(p, size=10.5, color=WHITE), align="c")], fill="12305F",
             radius=0.05, anchor="m", name=f"Phase label {k + 1}", chk=False)
        if done:
            text(s, LM + 0.46, y + ph / 2 + 0.24, 1.18, 0.22, [P(B("(Implemented)", size=8.5, color=HR, italic=True),
                                                                 align="c")], name="Implemented", chk=False)
        text(s, LM + 1.68, y + 0.04, lw - 1.75, ph - 0.08,
             [P(B(t, size=10, color=NAVY), align="c", after=1)] + [mb(x, size=8.5, after=0) for x in pts],
             {"size": 8.5}, anchor="m", name=f"Phase text {k + 1}")
    vdash(s, LM + lw + 0.12, y0, BOT)
    cx = LM + lw + 0.27
    cw = 5.0
    heading(s, cx, y0, cw, "COST MODEL AND JUSTIFICATION", size=13.5)
    rows = [["Item", "Cost rule", "Source"], ["50E cell", "1.00 CU each", "Budget basis"],
            ["LFP cell (IFR26650-33A)", "0.55 CU each", "Budget basis"], ["Enclosure", "5 CU per kg", "Budget basis"],
            ["BMS", "3.5 CU + 0.12 CU per probe", "Budget basis"], ["Fan (forced air)", "5 CU", "Budget basis"]]
    atable(s, cx, y0 + 0.34, [1.75, 2.0, cw - 3.75], [0.26] + [0.25] * 5, rows, size=8.5, name="Cost rules",
           align=["l", "c", "c"])
    rows = [["DESIGN", "BOM (CU)", "vs BASELINE"], ["Baseline · 13S9P passive", "136.2", "1.00×"],
            ["Option A · 13S9P forced air", "141.2", "1.04×"], ["Option B · 15S13P LFP", "139.2", "1.02×"]]
    ty = y0 + 0.34 + 0.26 + 5 * 0.25 + 0.1
    atable(s, cx, ty, [2.6, 1.15, cw - 3.75], [0.26, 0.26, 0.26, 0.26], rows, size=9, name="Design cost table",
           align=["l", "c", "c"], fills={2: GREENROW}, styles={(2, i): dict(font="Poppins", bold=True) for i in range(3)})
    jy = ty + 1.14
    text(s, cx, jy, cw, 0.3, [P(B("❝ ", size=13, color=HR), B("COST JUSTIFICATION", size=13, color=HR),
                                B(" ❞", size=13, color=HR), align="c")], name="Cost justification title")
    jw = (cw - 0.15) / 2
    otext(s, cx, jy + 0.34, jw, 1.12,
          [P(B("OPTION A vs BASELINE", size=9.5, color=TABTXT), align="c", after=2),
           mp("Fan add-on: **+5.0 CU (+3.7%)**", size=9, align="c", after=1),
           mp("Mass: **+0.48 kg (+4.6%)**", size=9, align="c", after=1),
           mp("~~Buys −42.5 min (−34%) charge time~~", size=9, align="c")], line=OB, fill="FFFDF0",
          name="Option A justification")
    otext(s, cx + jw + 0.15, jy + 0.34, jw, 1.12,
          [P(B("WHAT THE TWIN CORRECTED", size=9.5, color=TABTXT), align="c", after=2),
           mp("Option B cost: **0.90× → 1.02×**", size=9, align="c", after=1),
           mp("Baseline: **59.6 °C → 43.96 °C**", size=9, align="c", after=1),
           mp("Fails on **charge time**, not heat", size=9, align="c")], line=OB, fill="FFFDF0",
          name="Corrections box")
    vy = jy + 1.56
    heading(s, cx, vy, cw, "BUSINESS VALUE FOR THE ENGINEER", size=12)
    vw = (cw - 0.2) / 3
    vals = [("FEWER SURPRISES", ["**2 of 3** modules fail a limit in simulation", "before hardware"]),
            ("A CHEAP FIX, QUANTIFIED", ["**−34%** charge time", "for **+3.7%** cost"]),
            ("ONE TOOL, MORE PRODUCTS", ["Two-wheeler and **solar** profiles", "share one design file"])]
    for k, (t, pts) in enumerate(vals):
        otext(s, cx + k * (vw + 0.1), vy + 0.32, vw, BOT - vy - 0.32,
              [P(B(t, size=8.8, color=NAVY), align="c", after=2)] + [mp(p, size=8.5, align="c", color=HG)
                                                                     for p in pts],
              line=OB, size=8.5, anchor="m", inset=(0.05, 0.04, 0.05, 0.04), name=f"Value {t}")
    vdash(s, cx + cw + 0.12, y0, BOT)
    rx = cx + cw + 0.27
    rw = RM - rx
    otext(s, rx, y0, rw, 1.75,
          [P(B("RECOMMENDATION", size=13, color=HB), align="c", after=3),
           mp("**Option A** · 13S9P Samsung 50E · forced air", size=10, align="c", after=3),
           mp("Passes all 5 limits: **82.0 min, 43.09 °C, 10.87 kg, 1,873 Wh, 47.2 V**", size=9, align="c", after=3),
           mp("Manage: **fan reliability** and **6.15 °C spread**", size=9, align="c")], line=OB, lw=1.75,
          name="Recommendation box")
    otext(s, rx, y0 + 1.87, rw, 1.18,
          [P(B("WHO IT IS FOR", size=12, color=HB), align="c", after=3),
           mb("**Battery pack engineers** choosing cells, layout, cooling", size=9),
           mb("**Students and labs** learning module design", size=9)], line=OB, name="Audience box")
    otext(s, rx, y0 + 3.17, rw, 1.2,
          [P(B("BUSINESS MODEL", size=12, color=HR), align="c", after=2),
           mp("Free, open core for students and labs; paid hosted workspace for teams", size=9, align="c", after=2),
           P(B("TO CONFIRM", size=9, color=core.TAG_FG), align="c")], line=OB, name="Business box")
    icon(s, "triangle-alert", rx + rw / 2 - 0.3, y0 + 4.5, 0.6, "navy")
    text(s, rx, y0 + 5.14, rw, BOT - y0 - 5.14,
         [P(B("Software only so far.", size=11, color=HR), align="c", after=2),
          P(B("First hardware test: supervised, instrumented low-energy module, with a qualified review.", size=9.5,
              color=NAVY), align="c")], anchor="m", name="Safety note")


def s_appx_a(d: W1Deck) -> None:
    s = d.page("Appendix-A : hand checks & reference study",
               notes="Heat vs C-rate, the Round-1 arithmetic kept as a hand check, the PyBaMM reference cell and the "
                     "per-design energy audit.")
    y0 = 0.76
    w1 = 4.3
    text(s, LM, y0, w1, 0.42, [P(B("HEAT vs C-RATE (I²R)", size=13, color="7A3E00"), align="c")], fill="FFE599",
         radius=0.12, anchor="m", name="A label 1")
    data = CategoryChartData()
    data.categories = ["0.5C", "1C", "1.5C", "2C"]
    data.add_series("Heat (W)", (17.6, 70.2, 158.0, 280.9))
    gf = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, In(LM), In(y0 + 0.5), In(w1), In(2.6), data)
    ch = gf.chart
    chart_frame(ch, size=9)
    quiet_axes(ch, grid=False, vmin=0, vmax=330)
    ch.plots[0].vary_by_categories = False
    series_fill(ch.plots[0].series[0], TB)
    for i in (2, 3):
        point_fill(ch.plots[0].series[0].points[i], "E53935")
    ch.plots[0].gap_width = 55
    data_labels(ch.plots[0], '0.0" W"', size=9)
    gf.name = "Chart heat vs C-rate"
    text(s, LM, y0 + 3.15, w1, 0.62, [P(B("HEAT = N · I² · R:", size=9.5, color=HO), align="c", after=1),
                                       mp("117 cells × I² × 25 mΩ. Twice the current, **four times** the heat. "
                                          "~~Red:~~ above the 50E's 4.9 A charge limit.", size=8.8, align="c")],
         {"size": 8.8}, name="Heat caption")
    hy = y0 + 3.9
    text(s, LM, hy, w1, 0.36, [P(B("ROUND-1 ARITHMETIC (HAND CHECK)", size=11, color=HB), align="c")],
         name="Hand check title")
    rows = [["Quantity", "Value", "Status"], ["Module heat at 1C", "70.23 W", "Kept"],
            ["Steady state, passive", "59.58 °C", "Superseded"], ["Steady state, forced air", "43.43 °C", "Superseded"],
            ["Transient twin, Baseline", "43.96 °C", "Current"]]
    atable(s, LM, hy + 0.38, [2.0, 1.1, w1 - 3.1], [0.27] * 5, rows, size=9, name="Hand check table",
           align=["l", "c", "c"], styles={(4, i): dict(font="Poppins", bold=True, color=PASS) for i in range(3)})
    vdash(s, LM + w1 + 0.12, y0, BOT)
    mx = LM + w1 + 0.27
    mw = 4.3
    text(s, mx, y0, mw, 0.42, [P(B("PyBaMM REFERENCE CELL", size=13, color="7A3E00"), align="c")], fill="FFE599",
         radius=0.12, anchor="m", name="A label 2")
    kp = [("36.67 °C", "peak temperature"), ("1.453 Wh", "energy in"), ("1.383 Wh", "energy out"), ("64", "samples")]
    kw = (mw - 0.15) / 2
    for i, (v, lab) in enumerate(kp):
        x = mx + (i % 2) * (kw + 0.15)
        y = y0 + 0.55 + (i // 2) * 0.86
        text(s, x, y, kw, 0.76, [P(B(v, size=17, color=TB), align="c"), P(B(lab, size=9), align="c")], fill="FFFDF0",
             line=OB, line_w=1.25, radius=0.08, anchor="m", name=f"PyBaMM {lab}")
    rows = [["Setting", "Value"], ["Cell", "LG M50 (Chen2020 parameters)"],
            ["Model", "Single-particle + lumped thermal"], ["Ambient / start", "35 °C · 10% SOC"],
            ["Step 1", "0.5C charge, 600 s"], ["Step 2", "rest, 300 s"], ["Step 3", "0.5C discharge, 600 s"],
            ["Step 4", "rest, 300 s"]]
    atable(s, mx, y0 + 2.36, [1.3, mw - 1.3], [0.27] * 8, rows, size=9, name="PyBaMM settings")
    otext(s, mx, y0 + 4.66, mw, BOT - y0 - 4.66,
          [P(B("Why it is there:", size=10, color=HB), after=2),
           mb("An **independent electrochemical check** on single-cell behaviour", size=9),
           mb("Round-trip **1.383 / 1.453 Wh** at 0.5C, 35 °C", size=9),
           mb("Not a module model: calibration still needs **bench data**", size=9)], name="PyBaMM why")
    vdash(s, mx + mw + 0.12, y0, BOT)
    rx = mx + mw + 0.27
    rw = RM - rx
    text(s, rx, y0, rw, 0.42, [P(B("ENERGY AUDIT PER DESIGN", size=13, color="7A3E00"), align="c")], fill="FFE599",
         radius=0.12, anchor="m", name="A label 3")
    text(s, rx, y0 + 0.5, rw, 0.32, [P(B("PASS", size=13, color=HG), B(" / ", size=13, color=TABTXT),
                                       B("FAIL", size=13, color=HR), B(" CRITERIA", size=13, color=TABTXT),
                                       align="c")], name="Audit title")
    rows = [["Design", "Solver Wh", "Check Wh", "Status"], ["Baseline", "1,971.34", "1,970.91", "PASS"],
            ["Option A", "1,983.59", "1,983.13", "PASS"], ["Option B", "1,944.32", "1,944.47", "PASS"]]
    atable(s, rx, y0 + 0.86, [1.0, 1.05, 1.05, rw - 3.1], [0.28] * 4, rows, size=9, name="Energy audit",
           align=["l", "c", "c", "c"], styles={(j, 3): dict(font="Poppins", bold=True, color=PASS) for j in range(1, 4)})
    otext(s, rx, y0 + 2.08, rw, 1.3,
          [P(B("OBSERVATIONS", size=10, color=HO), align="c", after=2),
           mb("Largest gap **0.46 Wh** (under 0.03%)", size=9), mb("Heat closes: **16.1 + 0.2 + 18.3 = 34.6 Wh**",
                                                                    size=9),
           mb("Current **conserved** in every group", size=9)], name="Audit observations")
    text(s, rx, y0 + 3.45, rw, 0.3, [P(B("RESULT : ", size=11), B("ENERGY BOOKS CLOSE", size=11, color=HG))],
         anchor="m", name="Audit result")
    crop = (530 / 2880, 833 / 1800, (2880 - 2250) / 2880, (1800 - 1261) / 1800)
    Frame(s, SHOTS / "s6_validation.png", rx, y0 + 3.85, rw, crop=crop, url="validation", name="validation",
          alt="Validation evidence panel: 7 passed, 10 source-backed, physical calibration pending")


def s_appx_b(d: W1Deck) -> None:
    s = d.page("Appendix-B : prototype proof",
               notes="Four screens from the running prototype: workbench, results, compare and traceability.")
    text(s, 0.6, 0.68, 12.1, 0.3, [P(B("Live captures from the running prototype on canonical presets: build, simulate, "
                                       "compare and trace a 13S9P module at 35 °C.", size=11, color=HO), align="c")],
         name="Proof subtitle")
    shots = [("s1_workbench.png", (0, 0, 0, 0), "WORKBENCH"), ("s2b_results_overview.png",
                                                              (530 / 2880, 0, 630 / 2880, 0.3), "RESULTS"),
             ("s3_compare.png", (0, 0, 0, 0), "COMPARE"), ("s4c_traceability.png", (0, 128 / 1800, 0, 50 / 1800),
                                                          "TRACEABILITY")]
    cellw = (RM - LM - 0.3) / 2
    cellh = (BOT - 1.06 - 0.15) / 2
    for i, (f, crop, lab) in enumerate(shots):
        x = LM + (i % 2) * (cellw + 0.3)
        y = 1.06 + (i // 2) * (cellh + 0.15)
        lbl = text(s, x, y, 0.4, cellh, [P(B(lab + " – SCREEN", size=13, color=TB), align="c")], anchor="m",
                   name=f"Side label {lab}", chk=False)
        lbl.text_frame._txBody.bodyPr.set("vert", "vert270")  # vertical text keeps the box on the slide
        avail_w = cellw - 0.5
        w = avail_w
        while frame_height(SHOTS / f, w, crop) > cellh and w > 1:
            w -= 0.05
        Frame(s, SHOTS / f, x + 0.45 + (avail_w - w) / 2, y + (cellh - frame_height(SHOTS / f, w, crop)) / 2, w,
              crop=crop, url="localhost:8770", name=lab.lower(), alt=f"VoltTwin {lab.lower()} screen")


def s_appx_c(d: W1Deck) -> None:
    s = d.page("Appendix-C : project structure",
               notes="Repository structure by area with key files and test counts, then the technology table with "
                     "pinned versions from package.json and pyproject.toml.")
    y0 = 0.74
    root = text(s, 4.2, y0, 4.95, 0.42, [P(B("tataastra  (VoltTwin Studio workspace)", size=13, color=NAVY),
                                           align="c")], fill="EAF3FC", line=OB, line_w=1.75, radius=0.06, anchor="m",
                name="Root box")
    groups = [("apps/web", ["App.tsx · api.ts", "ui/Workbench.tsx", "viewport/Viewport.tsx", "results/Comparison.tsx",
                            "results/report.ts"]),
              ("services/simulation", ["electrical.py", "thermal.py", "control.py", "network.py",
                                       "verification.py · reference.py"]),
              ("services/api", ["main.py (FastAPI)", "jobs.py (supervisor)", "worker.py", "storage.py (SQLite)"]),
              ("packages", ["domain/geometry.py", "domain/validation.py", "domain/editor.ts", "domain/layouts.ts",
                            "contracts/index.ts"]),
              ("docs", ["models.md", "assumptions.md", "validation.md", "requirements-matrix.md",
                        "architecture-decisions.md"])]
    gw = (RM - LM - 4 * 0.15) / 5
    gy = y0 + 0.78
    for k, (t, items) in enumerate(groups):
        x = LM + k * (gw + 0.15)
        b = text(s, x, gy, gw, 1.62, [P(B(t, size=11, color="7A3E00"), align="c", after=3)] +
                 [P(B("• " + it, size=8.8, color=HR), align="l", after=0.5) for it in items], fill="FFFDF0", line=OB,
                 line_w=1.75, radius=0.06, inset=(0.12, 0.06, 0.08, 0.04), name=f"Group {t}")
        elbow(s, root, 2, b, 0)
    groups2 = [("tests/", ["domain: 40 pytest", "simulation: 20 pytest", "api: 9 pytest", "12 JS (node:test)"]),
               ("tests/e2e/", ["walkthrough.mjs (11 steps)", "dashboard.mjs", "verify-results.mjs"]),
               ("deck/", ["build_deck.py", "build_deck_w1.py", "capture_screens.cjs · make_icons.cjs"]),
               ("scripts/ · data/", ["scripts/home_sample.py", "data/presets/catalogue.json", "web/src/home/studio-sample.json"])]
    g2w = (RM - LM - 3 * 0.25 - 1.0) / 4
    g2y = gy + 1.78
    for k, (t, items) in enumerate(groups2):
        x = LM + 0.5 + k * (g2w + 0.25)
        text(s, x, g2y, g2w, 1.12, [P(B(t, size=10.5, color=NAVY), align="c", after=2)] +
             [P(B("•  " + it, size=8.5, color=NAVY), align="c", after=0.5) for it in items], fill=PINK, line=PINKLINE,
             line_w=1.25, radius=0.06, inset=(0.06, 0.05, 0.06, 0.04), name=f"Group2 {t}")
    text(s, LM, g2y + 1.2, RM - LM, 0.34,
         [P(B("6 simulation modules   |   69 pytest   |   12 JS tests   |   11-step walkthrough   |   0 paid licences",
              size=12.5, color=NAVY), align="c")], anchor="m", name="Structure summary")
    icon_circle(s, "github", 3.35, g2y + 1.78, d=0.42, fill=HR)
    text(s, 3.65, g2y + 1.6, 6.5, 0.36, [P(B("GITHUB PROJECT LINK –  ", size=11, color=HR),
                                           R("[LINK_TO_ADD]", size=10.5, color=core.TAG_FG, raw=True))], anchor="m",
         name="GitHub line")
    ty = g2y + 2.1
    connector(s, 0, ty, SW, ty, color=TB, width=1.0, tail=False, name="Section rule")
    rows = [["CATEGORY", "TECHNOLOGY", "VERSION / CONFIG", "PURPOSE"],
            ["Frontend", "React + TypeScript", "18.3.1 · 5.9.3 · Vite 5.4.21", "Workbench, results, reports"],
            ["3D", "Three.js", "0.169.0", "Exploded module, per-cell picking"],
            ["API", "FastAPI + uvicorn", "0.165.0 · 0.55.0", "Jobs, preflight, exports"],
            ["Numerics", "NumPy + SciPy", "2.5.5 · 1.18.1", "Sparse backward-Euler solve"],
            ["Reference", "PyBaMM", "26.11.0.1", "Electrochemical cell check"],
            ["Testing", "pytest · node:test · Playwright", "9.2.0 · Node · 1.65.2", "Unit, domain, browser e2e"]]
    widths = [1.8, 3.2, 3.6, RM - LM - 8.6]
    atable(s, LM, ty + 0.06, widths, [0.25] + [0.21] * 6, rows, size=8.5, first_col=False, name="Technology table",
           align=["c", "c", "c", "c"], plan_bottom=BOT + 0.02)


def elbow(s, a, a_site, b, b_site):
    return core.elbow(s, a, a_site, b, b_site, color=TB, width=1.5, name="Tree arrow")


def s_appx_d(d: W1Deck) -> None:
    s = d.page("Appendix-D : validation & traceability",
               notes="Each brief key point mapped to a feature and evidence; the Round-1 proposal against the "
                     "prototype; the hashed report evidence.")
    y0 = 0.74
    lw = 8.2
    connector(s, 0, y0 + 0.17, 1.6, y0 + 0.17, color=TB, width=2.5, tail=False, name="Rule left")
    text(s, 1.7, y0, 6.0, 0.34, [P(B("BRIEF KEY POINTS → FEATURE → EVIDENCE", size=13, color=TB), align="c")],
         name="D title 1")
    rows = [["#", "Brief key point (p. 3)", "VoltTwin feature", "Evidence", "Status"],
            ["1", "Select a manageable scope", "One 117/195-cell module; 512-cell ceiling", "synthetic-1s2p.json (PS-02)",
             "Verified"],
            ["2", "Define application, requirements, conditions", "Two-wheeler + stationary profiles; editable limits",
             "editor.ts, assumptions.md (PS-01)", "Verified"],
            ["3", "Cells, connections, cooling, sensing, protection, controls", "S×P, thermal nodes, BOM, probes, BMS",
             "test_geometry_drives_thermal… (PS-04)", "Verified"],
            ["4", "Datasheets, calculations, simulations", "Sourced ledger; 70.23 W hand check; PyBaMM",
             "models.md, catalogue.json (PS-10)", "Verified"],
            ["5", "Compare two options against a baseline", "Baseline, Option A, Option B; one scenario",
             "test_primary_identity… (PS-08)", "Verified"],
            ["6", "Measure energy, temperature, charge time, mass, size, cost", "All six recorded per run",
             "validation.md (PS-09)", "Model only"],
            ["7", "Document assumptions, sources, safety, results, limits", "Provenance, immutable runs, exports",
             "assumptions.md, tests/api (PS-10)", "Verified"],
            ["8", "Prototype and recommended next step", "Working app; bench test next",
             "README.md (PS-11, PS-12)", "Verified"]]
    styles, fills = {}, {}
    for j in range(1, 9):
        ok = rows[j][4] == "Verified"
        styles[(j, 4)] = dict(font="Poppins", bold=True, color=PASS if ok else WARN)
        styles[(j, 3)] = dict(size=8, color=MUTED)
        fills[(j, 4)] = "EAF7E4" if ok else "FFF4D6"
    atable(s, LM, y0 + 0.42, [0.3, 2.4, 2.55, 2.05, lw - 7.3], [0.28] + [0.43] * 8, rows, size=8.5, name="Brief matrix",
           align=["c", "l", "l", "l", "c"], styles=styles, fills=fills, plan_bottom=4.9)
    py = 4.98
    text(s, LM, py, lw, 0.32, [P(B("ROUND-1 PROPOSAL vs PROTOTYPE", size=12, color=TB), align="c")], name="D title 2")
    rows = [["Area", "Round-1 proposal", "Prototype"],
            ["Stack", "Next.js · MongoDB", "Vite + React · SQLite, hashed runs"],
            ["Physics", "Steady state Q = N·I²·R, T = Tamb + Q·Rth", "Transient per-cell network, BMS in the loop"],
            ["Baseline", "59.6 °C, fails on temperature", "43.96 °C; fails on charge time (124.5 min)"],
            ["Cost ratio", "A 1.15×, B 0.90×", "A 1.04×, B 1.02× (itemised BOM)"],
            ["Claims dropped", "\"< 1 s per slider move\", runaway onset as a limit", "Solver time quoted: 0.18–0.36 s"]]
    atable(s, LM, py + 0.34, [1.25, (lw - 1.25) / 2, (lw - 1.25) / 2], [0.25] + [0.27] * 5, rows, size=8.5,
           name="Proposal vs prototype", plan_bottom=BOT)
    vdash(s, LM + lw + 0.12, y0, BOT)
    rx = LM + lw + 0.27
    rw = RM - rx
    text(s, rx, y0, rw, 0.34, [P(B("REPORT EVIDENCE", size=13, color=TB), align="c")], name="D title 3")
    f = Frame(s, SHOTS / "s4_report_hashes.png", rx, y0 + 0.4, rw, crop=(0, 0, 0, 0.42), url="report",
              name="report hashes", alt="Report: recorded inputs with job, design hash and scenario hash")
    yy = y0 + 0.4 + f.h + 0.1
    otext(s, rx, yy, rw, BOT - yy,
          [P(B("Every run carries:", size=10.5, color=HB), after=2),
           mb("**Job** 9ce9d3d6-2496-4aef-8099-4bbc7963a3c1", size=8.5),
           mb("**Design hash** 8ad51177…745a36", size=8.5),
           mb("**Scenario hash** 46497cde…77bbdc7", size=8.5),
           mb("The same hashes in **CSV, HTML and JSON**", size=8.5)], name="Hash notes")


def s_refs(d: W1Deck) -> None:
    s = d.page("References", notes="References for datasheets, models, tools and the brief. Links to be added.")
    y0 = 0.8
    hw = (RM - LM - 0.5) / 2
    heading(s, LM, y0, hw, "ACADEMIC REFERENCES (IEEE FORMAT)", color=HO, size=14)
    acad = [('[1] C.-H. CHEN ET AL., "DEVELOPMENT OF EXPERIMENTAL TECHNIQUES FOR PARAMETERIZATION OF MULTI-SCALE '
             'LITHIUM-ION BATTERY MODELS,"', "J. ELECTROCHEM. SOC., VOL. 167, 080534, 2020. — LG M50 PARAMETERS FOR OUR "
                                               "REFERENCE CELL."),
            ('[2] V. SULZER, S. G. MARQUIS, R. TIMMS, M. ROBINSON, S. J. CHAPMAN, "PYTHON BATTERY MATHEMATICAL '
             'MODELLING (PYBAMM),"', "J. OPEN RES. SOFTW., VOL. 9, NO. 1, P. 14, 2021. — REFERENCE STUDY ENGINE."),
            ('[3] M. DOYLE, T. F. FULLER, J. NEWMAN, "MODELING OF GALVANOSTATIC CHARGE AND DISCHARGE OF THE '
             'LITHIUM/POLYMER/INSERTION CELL,"', "J. ELECTROCHEM. SOC., VOL. 140, NO. 6, 1993. — ELECTROCHEMICAL "
                                                 "MODEL BACKGROUND."),
            ('[4] T. G. TRANTER ET AL., "LIIONPACK: A PYTHON PACKAGE FOR SIMULATING PACKS OF BATTERIES WITH PYBAMM,"',
             "J. OPEN SOURCE SOFTW., 2022. [REF_TO_VERIFY] — PACK-LEVEL COMPARISON.")]
    paras = []
    for a, b in acad:
        paras.append(P(B(a, size=9.5, raw="[REF_TO_VERIFY]" in a), after=1))
        paras.append(P(R(b, size=8.5, raw="[REF_TO_VERIFY]" in b), after=8))
    text(s, LM + 0.1, y0 + 0.42, hw - 0.1, 5.7, paras, name="Academic refs")
    connector(s, LM + hw + 0.25, y0, LM + hw + 0.25, BOT, color=DASH, width=1.0, tail=False, dash=True,
              name="Ref divider")
    rx = LM + hw + 0.5
    heading(s, rx, y0, hw, "DATASHEETS & BRIEF", color=HO, size=14)
    ds = [('[5] TATA ELXSI, "TELIPORT SEASON 4, CASE STUDY 2: REUSABLE DIGITAL PLATFORM FOR DESIGNING BATTERY '
           'ENERGY SYSTEMS."', "— THE PROBLEM STATEMENT; KEY POINTS MAPPED IN APPENDIX-D."),
          ('[6] SAMSUNG SDI, "SPECIFICATION OF PRODUCT: INR21700-50E," V1.0, OCT. 2021.',
           "— 4.9 AH, 3.63 V, 69.5 G, 4.9 A MAX CHARGE."),
          ('[7] PLB, "IFR26650-33A LITHIUM IRON PHOSPHATE CELL DATASHEET."', "— OPTION B CELL.")]
    paras = []
    for a, b in ds:
        paras.append(P(B(a, size=9.5), after=1))
        paras.append(P(R(b, size=8.5), after=8))
    text(s, rx, y0 + 0.42, hw, 2.4, paras, name="Datasheet refs")
    hdash(s, rx, RM, y0 + 2.9)
    heading(s, rx, y0 + 3.02, hw, "INDUSTRIAL & SOFTWARE REFERENCES", color=HO, size=14)
    ind = [('[8] MATHWORKS, "SIMSCAPE BATTERY" DOCUMENTATION.', "— COMMERCIAL PACK MODELLING COMPARISON."),
           ('[9] NREL, "BATTERY LIFETIME ANALYSIS AND SIMULATION TOOL (BLAST)," 2014.', "— AGEING CONTEXT."),
           ('[10] ARGONNE NATIONAL LABORATORY, "BATPAC: BATTERY PERFORMANCE AND COST MODEL."', "— COST CONTEXT.")]
    paras = []
    for a, b in ind:
        paras.append(P(B(a, size=9.5), after=1))
        paras.append(P(R(b, size=8.5), after=8))
    text(s, rx, y0 + 3.44, hw, 1.9, paras, name="Industrial refs")
    text(s, rx, BOT - 0.62, hw, 0.6, [P(B("Demo video: ", size=10.5, color=HR), R("[LINK_TO_ADD]", size=10,
                                                                                 color=core.TAG_FG, raw=True)),
                                       P(B("GitHub repo: ", size=10.5, color=HR), R("[LINK_TO_ADD]", size=10,
                                                                                   color=core.TAG_FG, raw=True))],
         anchor="m", name="Links")


def main() -> None:
    sample = json.loads(core.SAMPLE.read_text())
    d = W1Deck()
    s_title(d)
    s_problem(d)
    s_architecture(d)
    s_flow1(d)
    s_flow2(d)
    s_designs(d)
    s_results(d, sample)
    s_comparison(d)
    s_robustness(d)
    s_constraints(d)
    s_edge(d)
    s_roadmap(d)
    s_appx_a(d)
    s_appx_b(d)
    s_appx_c(d)
    s_appx_d(d)
    s_refs(d)
    d.save()
    print(f"wrote {OUT} ({len(d.prs.slides)} slides)")
    for w in core.WARNINGS:
        print("WARN", w)


if __name__ == "__main__":
    main()
