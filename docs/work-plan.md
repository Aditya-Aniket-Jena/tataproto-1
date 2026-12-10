# Implementation ownership

The supplied working directory was empty on inspection. Shared checkout, one writer per path. The lead owns the interfaces below, dependency installation, browser/API binding, build/start, final acceptance and release. All agents work against contract 1. Source files are the master prompt and case study in ~/Downloads and the proposal at ~/Downloads/1790163819038-Teliport S4_Case Study and Submission Template (1)/tata6/VoltTwin_Full_Submission.pdf. Page 2 and 3 renders are in /tmp/volttwin-review/poster-{2,3}.png for the session.

| Work package | Exclusive editable paths | Initial state |
|---|---|---|
| Requirements, presets and domain compilation | packages/domain, data/presets, tests/domain, docs/requirements-matrix.md, docs/assumptions.md | Queued |
| Workbench, light UI, inspectors, protocol editing | apps/web/src/ui | Queued |
| 3D editor, spatial interaction, geometry tools | apps/web/src/viewport | Queued |
| Network solver, reference-cell solver, verification | services/simulation, tests/simulation, docs/models.md | Queued |
| API, jobs, storage, exports | services/api, tests/api | Queued |
| Results, comparison, recommendation, evidence | apps/web/src/results, tests/e2e, docs/acceptance.md | Queued |
| Integration, runtime, final verification | packages/contracts, apps/web/src/App.tsx and main.tsx, root manifests, scripts, remaining docs | Active |

Review gates: integration on a small module, three proposal runs, actual browser workflow, numerical review, repeatable launch. Changes to public keys require agreement with the lead. Use only measured evidence for Done.
