# Curved packs and solar layouts

## Curved packs

Choose **New project → Curved scooter pack**, or choose **Curved / banana** in an existing project's Geometry and enclosure controls. The template is a generic parametric shape, not a reverse-engineered manufacturer pack.

The centreline length, cross-section width and 10–150° bend define an annular-sector footprint. Twenty-four straight segments approximate each arc. The inner radius must be positive. Both the browser and Python backend derive the same centred 50-vertex footprint from the saved curve parameters. The enclosure envelope follows its bounds.

**Apply curve and repack** places the requested cells into the footprint at the selected grid or staggered spacing and layer count. The operation retains cell IDs, electrical membership and surviving probes, and resets cell transforms. If the requested count cannot fit, the edit is rejected and the previous assembly is preserved. The same protection now applies to custom footprint repacking. Manual moves still use the existing inspector and viewport tools; preflight checks wall, lid and cell clearance before a run.

The enclosure mesh, collision checker, BOM shell mass, thermal shell capacity/boundaries and printable footprint all use this same outline. Cells retain their individual electrical and thermal nodes. A single shape can contain cylindrical, prismatic or pouch cells; rectangular-cell containment uses conservative projected bounds. Detailed busbar routing and continuous curved CAD surfaces remain schematic.

## Solar modules and racks

**New project → Solar module stack / Solar rack system** starts a stationary project with illustrative prismatic cells and a charge/rest/discharge experiment. Cell parameters retain the catalogue's illustrative provenance. Solar system layout can also arrange any existing stationary module.

The saved `rack` object contains the layout kind, rack/stack count, levels, modules per level, vertical and horizontal spacing, rack separation, and modules in series per string. Limits are 8 racks × 12 levels × 4 modules (384 identical modules). Positions are stable `R1-L1-M1` style IDs. Changing the physical counts resets series wiring to 1S when its former value no longer divides the module count.

The **Rack overview** is a separate interactive Three.js scene with instanced module shells, fronts and handles plus shelves and frame posts. Drag to orbit, scroll to zoom, click to select a module, or use the module-position dropdown. **Inspect module cells** opens the shared representative module editor. Without WebGL, a labelled front-elevation SVG provides keyboard-accessible position selection. Display selection does not modify the project or assign independent designs to rack slots.

For N identical modules connected with S modules in series and N/S parallel strings:

- Nominal voltage = S × module nominal voltage.
- Capacity = N/S × module capacity.
- Nominal and 90% usable energy = N × the respective module energy.
- Module mass and BOM subtotals = N × module metrics; rack frame, inverter and cables are excluded.

The backend validates complete parallel strings and returns `metrics.rack` alongside the existing **module** metrics. Application guardrails and all solver traces continue to describe one representative module. Rack airflow, inter-module thermal coupling, protection coordination and system charge control are not solved. Spacing changes the rack arrangement, not the module's cooling coefficient. The standalone HTML report includes the saved elevation, system planning totals and this distinction. Project JSON includes all curve and rack settings.

## Compatibility and verification

Wire schema version remains 1 with optional `enclosure.curve` and `design.rack` additions. Existing projects remain valid. A curved enclosure requires its curve parameters. Rack layouts require the solar profile; changing to the vehicle profile removes the rack layout. Design hashes include the additions, preserving existing stale-result checks. Older application builds cannot import these extended designs.

```sh
npm run build
npm run test:layouts
.venv/bin/python -m pytest -q
node --test apps/web/src/viewport/viewport.test.mjs
node tests/e2e/verify-results.mjs
VOLTTWIN_LAYOUTS=1 npm run test:e2e
```

The layout test uses the production TypeScript generator and Three.js scene, then sends its generated designs to the Python validator, thermal compiler and real network solver. Checks cover 10°, 70° and 150° bends, stable 117-cell IDs/probes, prismatic/pouch packing, unchanged input after failed packing, arc area and thermal/BOM agreement, non-overlapping rack positions, complete string validation and frontend/backend system totals. The browser extension exercises new-project templates, saved arc/rack edits, reload, representative module runs, position selection and the system report.

Observed verification on 8 December 2026: 65 Python tests, three layout integration test groups, six viewport geometry test groups and the numerical baseline/A/B acceptance passed. The seven existing browser groups and three new layout browser groups passed at 1440 × 900. The layout browser groups reported no page errors, including repeated teardown/recreation of the cell editor. Headless Chromium used the compatibility projection because WebGL was unavailable on this host. The production rack meshes, instance transforms and bounds were checked in Node with the installed Three.js implementation; GPU appearance and gesture performance were not measured. Switching views also fixes an installed Three.js r169 cleanup defect by disconnecting TransformControls and disposing its actual helper tree.
