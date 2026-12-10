# Workbench verification

The workbench opens on the editable passive 13S9P module. The shared project drives the 3D object selection, electrical groups, cooling boundary, probe attachments, experiment steps, project limits and solver jobs. The saved baseline keeps its original revision when a new module is created.

| Check | Observed evidence |
|---|---|
| Production build | `npm run build` passed full TypeScript checking and Vite bundling after the final editor fixes. |
| Desktop layout | Chromium loaded the actual app against an isolated local API at 1440 × 900. The viewport area measured 877 × 451 CSS pixels. A canvas was present. The baseline summary showed 47.2 V, 44.1 Ah, 1.87 kWh usable and 10.39 kg. |
| Project creation and component selection | Browser actions created a 3S2P cylindrical module through New project, expanded Group 01, selected C001 and opened its absolute transform inspector. |
| Physical edits and persistence | The same browser selected the prismatic and pouch templates, changed the rectangular enclosure to an L shape, applied a four-vertex custom footprint and selected forced air. Independent inspection of the isolated project's SQLite revision snapshots confirmed six cells, a pouch cell definition, four vertices and the air boundary. |
| Study data entry | Component checks accepted signed current and power CSVs with units and decoded the supplied samples. They rejected duplicate timestamps, missing unit headers, a duration greater than 24 hours and out-of-range values. Custom-shape edits preserved cell capacity and set the changed dimensions' provenance to user input. |
| Solver and comparison | The lead's browser observations and full numerical tests are in `docs/validation.md`. The controller uses the shared operation-busy state throughout a three-design study. |

The UI uses resizable side panels, keyboard-operable form controls, modal focus management and narrow-width side drawers. The isolated browser's screenshot capture did not return an image. Desktop dimensions and revision evidence above came from the rendered DOM and persisted application data. Mobile visual acceptance and every possible combination of advanced controls were outside this package's verified observations.
