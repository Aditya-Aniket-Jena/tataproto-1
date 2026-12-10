# Viewport verification

The scene uses the revision’s stable component IDs, metre dimensions, enclosure footprint and XYZ transforms. The network result index is resolved from its recorded cell ID array at every sample. A quantitative field requires a complete, unique ID match. The application also checks the immutable design hash before passing recorded frames to the viewport.

## Reproduce

From the repository root, run the following after installing the locked JavaScript dependencies.

```sh
npm run typecheck
node --test apps/web/src/viewport/viewport.test.mjs
VOLTTWIN_GEOMETRY_BENCH=1 node --test apps/web/src/viewport/viewport.test.mjs
```

All six geometry tests passed. They execute the installed Three.js mesh, raycaster, transform and per-instance colour code. The optional nameplate canvas has no drawing context in this Node test. Synthetic two-cell examples and the actual 117-cell baseline and 195-cell LFP seed are used.

| Observed check | Evidence |
|---|---|
| Picking survives reordered and duplicated cells | Downward rays hit each expected stable cell ID. The clipping condition reveals the underlying holder. |
| Heat colours follow result IDs | Reversing the result order leaves temperatures on the correct sleeves. Missing, repeated or unrelated IDs suppress the quantitative faces. Fixed limits produce the expected colours. |
| Data and geometry share metre scale | Quantitative caps fit the actual terminal height. Rotating a cell 90° exchanges its height and depth bounds. A known clearance matches the box calculation. |
| Presentation and design state stay distinct | Selection, preview transforms, clipping/cutaway ingredients, hidden and exploded geometry preserve the canonical input. A committed move changes the selected cell position and retains group membership. |
| Forms and primary presets | Cylinder, prismatic and pouch templates each retain a selectable body and terminals. The primary 117- and 195-cell assemblies use instanced bodies with unique IDs. |

## CPU measurement

MacBook Air, Apple M3, 8 GB, Node 26.11.1, Three.js r169. Each configuration ran three warm-ups and 20 measured iterations in one process. The benchmark measures CPU assembly construction, updates to quantitative instance colours and a single ray pick. The last fixture duplicates the 195-cell geometry onto a second layer to exercise a larger rendering workload. Numerical simulation is absent from this benchmark.

| Cells | Assembly median / p95 (ms) | Colour update median / p95 (ms) | Ray pick median / p95 (ms) |
|---|---:|---:|---:|
| 117 | 0.623 / 0.868 | 0.026 / 0.060 | 0.581 / 0.809 |
| 195 | 0.911 / 3.084 | 0.060 / 0.075 | 0.418 / 0.542 |
| 390 synthetic | 1.039 / 1.624 | 0.101 / 0.203 | 0.748 / 0.941 |

GPU frame rate, screenshot appearance and browser gesture timings require an actual browser session. See the integrated validation record for that evidence.

## Interactive checks

1. Open the passive design. Click an exposed sleeve or terminal and check its ID in the inspector. Shift-click adds to the selection. Box select tests projected cell centres. Drag to orbit, right-drag to pan and scroll to zoom.
2. Choose Move or Rotate. Enter offsets in mm or degrees and apply them, or drag the coloured gizmo. Undo restores the earlier design. **F** frames the selection. The camera menu switches views and projection.
3. Open **Display settings** for bounds, dimensions, cutaway, transparency, hidden enclosure, wireframe and horizontal clipping. **Measure two points** reads Euclidean distance between clicked world surfaces. Exploding the scene affects its presentation.
4. Run the network and open Results. Scrub the recorded samples, choose a field, select the displayed minimum or maximum and inspect that cell’s ID. A fixed temperature range can be supplied from Results. Export the current canvas as PNG using the camera menu.

## Modelling and interaction bounds

Opaque walls, holders, fasteners, cell terminal details, the fan and collector routes are schematic geometry. A sectioned tray is the opening view; the design retains its full envelope height. Terminal profiles use form-factor proportions. Parallel collector strips connect the recorded group members. Series risers in Connections illustrate the group graph. Detailed routing, contact resistance from CAD, mesh-based collision and manufacturing tolerances require additional modelling.

Axis-aligned conservative cell bounds supply the wall-clearance readout on rectangular enclosures. The preflight validator covers nonrectangular footprints. Display selection sets group objects for inspection. Electrical edits use the engineering inspector. Raw duplication or removal can make a module invalid until its topology is reconciled; preflight reports that state.

The interactive WebGL path renders one colour per cell from recorded sample data and demand-renders with a capped screen pixel ratio of 1.65. A browser without WebGL uses a CPU-projected schematic and numeric edits. The fallback does not offer shaded GPU materials or visible draggable 3D gizmos. Browser context loss exposes a restart control.
