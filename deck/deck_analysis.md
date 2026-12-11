# Winning-deck analysis: Teliport Season 3 winners

**Inputs.** Two winning decks: Winner 1 is Team GARUD, Off-Highway GNSS-denied navigation. Winner 2 is Team Destiny, Avionics UAV landing on a moving train. Both arrived as PDFs exported from Canva, not as .pptx files. I extracted everything programmatically from the PDF layers, using `inspect_winners.py` with PyMuPDF plus `pdffonts` and `pdfinfo`:
- text spans (font, size, colour)
- vector drawings (fills, strokes, shape types)
- image placements
- page margins

I also rendered all 32 slides with `pdftoppm` and inspected each one. The raw per-slide numbers are in `winner_metrics.json`.

Sizes are reported two ways. "pt" is the original 20 × 11.25 in Canva canvas. "→ pt" is the same size scaled to a 13.333 × 7.5 in PowerPoint canvas (×0.667).

## 1. Measured specs

| | Winner 1 (GARUD) | Winner 2 (Destiny) |
|---|---|---|
| Canvas | 1440 × 810 pt (20 × 11.25 in, 16:9), Canva | Same; Canva, then iLovePDF |
| Structure (16 pp.) | Title, then 10 content slides, then Appendix A–D, then References | Title, then 10 content slides, then Thank You, References and 3 Annexure slides |
| Fonts (share of characters) | Poppins 91% (Regular 46, Bold 36, Italic 6, Bold Italic 3), Canva Sans 8% | Poppins 71% (Bold 56, Regular 15), Aileron 23%, Canva Sans 5%, Arimo/Arial 1% |
| Title | Poppins Bold 36 pt → 24 pt, white, uppercase, centred in a blue band (#3D86C6, sampled) | Poppins Bold 35–37 pt → 24 pt, white, uppercase, left-aligned in a sky band (#3BADF6, top 8.2% of the slide) |
| Body sizes | 10–17 pt → **6.7–11.3 pt**. The most common size is 10 pt → 6.7 pt | 13–17 pt → **8.7–11.3 pt**. The most common size is 13 pt → 8.7 pt |
| Distinct sizes per slide | 8–22 | 5–16 |
| Words per content slide | 333–602 (mean 364 over the whole deck) | 176–319 (mean 167 over the whole deck) |
| Text colours | Navy #003068 / #003060 (65%), blue #2070B8, amber #C07008, red #D02038, green #40A010 | Navy and royal blues #004098 / #005090 / #003080 / #0048B0 (57%), black 20%, white 20% (on blue headers) |
| Fills (share of filled area) | Pale yellow #FFFFCC (17%), blue #3D86C6, navy #003060, amber #F8B040, table header yellow #FFE670 | Alice blue #ECF8FF (28%), sky #3BADF6 (11%), royal #0D63C9 (11%), pale blue #C0E8FF |
| Strokes | Orange #F09820 card borders (81), blue #4088C8 / #0058A8 (85) | Navy #004098 (106), black (38), red #FF3030 annotation boxes (9) |
| Vector shapes per content slide | 96–191 (rectangles, connectors, rounded cards) | 40–426 (icons as paths, tables, arrows) |
| Images per content slide | 2–10, covering 3–26% of the slide. Screenshot appendices cover 62–63% | 5–27, covering 16–69%. More pictorial: icons, renders, MATLAB plots |
| Background pixels (whitespace) | 54–75% on content slides | 41–73% on content slides |
| Text margins | Text runs to 0.1–2.3% of the edge (about 0.02–0.46 in) | ≤ 1.2% of the edge |
| Navigation | Bottom tab bar with 6 sections. The active tab is filled #3D86C6 with white text | Bottom tab bar with 5 sections. The active tab is marked by a #0C57BB bar above it |
| Branding | Teliport logo top-left, Tata Elxsi logo top-right on every slide. Official template on the title slide | Tata Elxsi logo top-right. Official template on the title and Thank You slides |

## 2. Slide-by-slide anatomy

**Winner 1:**
1. Template title slide
2. Problem & Solution in three columns: Problem, then Objectives with ≤ targets, then System overview. Also an existing-methods table and a numbered solution
3–4. Architecture: multi-level fusion boxes, software-stack table with node counts, equations
5–6. Implementation, levels 1–5: purpose and objective cards, mode table, failover state machine, KPI blocks
7. Dataset table with YouTube and GitHub links
8. Constraints: impact heat map, radar ("coverage out of 5"), mitigation rows with HIGH/MEDIUM and IMPLEMENTED/PARTIAL/FUTURE pills, a "80% mitigated" donut
9. PASS/FAIL tables per dataset, **including FAIL rows**
10. Cross-dataset bars, radar and grade table
11. Five-phase roadmap, BOM in ₹, ROI and payback, market pie
12–15. Appendices: extra results, simulator screenshots, repo tree, validation plots
16. IEEE references

**Winner 2:**
1. Template title slide
2. Stage-wise problem strip (6 phases × problems/needs), star-rated competitor table, industry precedent
3–8. One subsystem per slide: mechanism storyboard, equations, EKF block diagram, sensor list with photos, RF-DETR vs YOLO radar plus a traffic-light table, control-response plot, fail-safe trigger ladder
9. Annotated Webots screenshots (red boxes and arrows) plus a 4-stage test pipeline
10. Exploded component layout with masses, optimisation curve
11. Risk table, probability × impact matrix, V-model, 6-month Gantt chart
12. Thank You
13. References
14–16. Annexure plots and links

## 3. Component inventory (both decks)

- Title band and bottom section tracker on every content slide.
- Bordered module cards, each with a bold heading, 2–5 bullets and key numbers in bold or colour.
- Native-looking tables with a coloured header row; values next to thresholds; PASS/FAIL or traffic-light cells; star ratings.
- Block and flow diagrams with elbow connectors, dashed group frames and curly braces. A state machine in Winner 1, a V-model in Winner 2.
- Charts:
  - radar (both decks)
  - grouped bars, CDF and line plots
  - heat maps and risk matrices
  - donut and pie
  - Gantt chart
  - optimisation curve
- Equations with variable glossaries (Kalman, factor graph, sliding mode, protection level).
- Status pills (HIGH/MEDIUM/LOW; IMPLEMENTED/PARTIAL/FUTURE) and KPI tiles ("45 unit tests", "3 CI/CD workflows").
- Evidence images: simulator and tool screenshots (Foxglove, Webots), MATLAB/matplotlib plots, a repo tree, hardware photos and icons.
- Links: YouTube demo and GitHub repo, shown large with logos.
- IEEE-style references; annexures for overflow evidence.

## 4. What both winners did (the patterns judges rewarded)

1. **Every slide is a self-contained mini-poster.** Each has one topic, 3–6 modules and numbers everywhere. They are built to be read without a presenter.
2. **Requirements shown as thresholds, then measured against them.** For example ≤ 1.0 m CEP95 → 0.238 m PASS, or < 10 cm landing accuracy. Failures stay visible.
3. **Honest status language** (PARTIAL, FUTURE, FAIL, "critical analysis"). This reads as engineering maturity, not weakness.
4. **Proof that something runs:** simulator screenshots, plots from real runs, test counts, CI pipelines, repo structure, demo video and GitHub links.
5. **A comparison against alternatives** (existing-methods table; star-rated competitors; RF-DETR vs YOLO radar).
6. **Risk handled explicitly:** heat map or matrix, then mitigation, then status.
7. **A business close:** BOM, ROI, payback and market (Winner 1), or V-model plus Gantt (Winner 2).
8. **Annexures absorb depth** so the 10 content slides stay on message. References in IEEE format.
9. **A fixed frame:** logos, title band and section tracker. A judge always knows where they are in the deck.

## 5. Visual craft: what makes them feel human-made

- **Real artefacts over decoration.** Run plots, tool UIs, terminal and repo views carry the slides. Stock imagery is rare and icons are small.
- **Layout variety.** No two content slides share a grid: 3 columns, 2 + 1, a full-width diagram, a table with a chart rail, a storyboard column.
- **Hand-placed connectors.** Curly braces, elbow arrows, dashed dividers and numbered markers that tie a screenshot to its caption.
- **Annotated screenshots.** Winner 2 draws red boxes on Webots frames with arrows to italic captions. Winner 1 labels each Foxglove view with a rotated tag.
- **Team voice.** "How will we proceed?", "Why these datasets were selected?", a rhetorical hook ("When GNSS goes dark, does autonomy collapse?"), and closing quote lines.
- **Weaknesses to beat:**
  - Body text at 6.7–9 pt equivalent.
  - Typos in titles (Winner 2: "ARCHITECHURE", "SCENERIOS", "OBSTACKLE"; Winner 1: "JUSTIFICATON").
  - Clipped headers (Winner 2 slide 9) and overlapping text (Winner 1 slide 3).
  - A title shrunk to fit (Winner 1 slide 8, 29.8 pt).
  - Low-resolution raster plots with unreadable axes.
  - 3–4 font families.
  - Margins of about 0.1 in.

## 6. Design direction for the VoltTwin deck

**Principle:** match the winners' evidence density, but carry it with native charts, tables and annotated real screenshots instead of paragraphs. Fix every craft weakness listed above.

| Decision | Choice |
|---|---|
| Canvas and grid | 13.333 × 7.5 in (16:9; imports to Canva as 1920 × 1080). 12-column grid, 0.5 in outer margins, 0.25 in gutters. Header 0.35–1.15 in, content 1.3–6.75 in, tracker 6.95–7.3 in |
| Frame | Teliport S4 logo top-left and Tata Elxsi logo top-right (official), as both winners did. White header with a small uppercase **eyebrow** (section) above a left-aligned **action title** that states the slide's conclusion. Bottom section tracker with 6 tabs; the active tab is a teal pill. No full-width colour bands or edge stripes: brand presence comes from the logos and tracker, and the slides read cleaner than a template |
| Fonts (Canva-safe) | **Poppins** for titles, numbers and labels; **Inter** for body and tables. Two families only |
| Type scale (13.33 in canvas) | Action title 24 pt SemiBold (one line, ≤ 2). Eyebrow 10.5 pt caps, tracked. Module heads 13 pt SemiBold. Body 12–14 pt. Tables 10.5–11 pt. Captions and sources 10 pt. KPI numerals 28–36 pt. **Smallest text on any slide: 10 pt, about 1.5× the winners' common size** |
| Density target | 90–160 words per content slide (Winner 2 averaged 167, Winner 1 364). Each slide has 1 title plus 3–5 modules, and at least one native visual |
| Palette | Teal **#0C736D** is the brand accent and the colour used in the app (about 60% of accent use). Other colours: ink **#0E1B2B** (text), slate **#4A5A6A** (secondary), muted **#7A8794** (captions), surface **#F4F7F8**, line **#DDE3E7**, teal tint **#E3F1EF**. Thermal scale **#2F6FD0 → #49A27A → #E9B44C → #D9533B**, the same semantics as the app's heat maps. Status colours: pass **#1F8A5B**, fail **#C8412F**, partial **#C98314**. Teliport orange **#F7941D** stays inside the logos and the title slide only |
| Components | Module card (white, 1 pt #DDE3E7 border, 0.08 in radius, no side stripes). KPI tile. Pass/fail/partial pills. Numbered teal callout badges with leader lines. Native browser frame (3 dots + URL pill) around each screenshot. Equation card with glossary. Status table. Native charts: bar, clustered bar, stacked bar, radar. Native 117-circle cell heat map. Architecture blocks with elbow connectors |
| Charts | All native and editable. Inter 10 pt axis labels in slate, 0.75 pt #E6EBEE gridlines, no chart borders, data labels on, one colour per design across the deck: Baseline slate **#5B6B7A**, Option A teal **#0C736D**, Option B amber **#C98314** |
| Screenshots | Fresh 2× captures (2880 × 1800) of the running app with the canonical presets. Each sits in a native browser frame with editable numbered callouts, the cleaner version of Winner 2's red-box annotation |
| Voice | Plain engineering English, units on every number, honest statuses (FAIL, PARTIAL, FUTURE), team voice in module heads. Banned: revolutionizing, seamless, cutting-edge, empowering, game-changer, unlock, leverage |
| Layout rotation | No two consecutive slides share a grid. See the blueprint for the per-slide pattern and which winner technique each one borrows |

**Assets.** I can crop the Teliport and Tata Elxsi logos from your proposal PDF; its poster pages are 7680 × 4320 rasters, so the crops will be crisp. I can also reuse its Season 4 title background, though at 1280 × 720 it will be slightly soft. If you have the original template or logo files, put them in `deck/deck_assets/` and the build will prefer them.
