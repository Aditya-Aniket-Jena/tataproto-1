# Architecture decisions

The supplied project directory was empty. Six agents implemented disjoint packages against the shared contract in `packages/contracts/index.ts`. The lead owns integration and dependency manifests.

React, TypeScript and Vite provide a static browser client with direct Three.js rendering. This substitutes for the proposed Next.js/R3F stack to use a reproducible locally available dependency graph and a single same-origin FastAPI server. Domain inputs remain independent of rendering.

SQLite with compressed numerical artifacts substitutes for MongoDB for local operation. Immutable revisions, optimistic save conflicts, engine fingerprints and design/scenario hashes preserve traceability. Two supervised subprocesses execute numerical jobs outside HTTP handlers. Interrupted, cancelled and protection-terminated jobs retain distinct states.

The default network uses branch current balance and transient thermal nodes. The independent PyBaMM experiment uses its own documented LG M50 parameterization. The proposal's steady-state calculation remains a reference calculation. Cost is a transparent assumed BOM in cost units. Calibration and physical validation remain future work.
