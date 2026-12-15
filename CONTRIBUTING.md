# Contributing to VoltTwin Studio

Thank you for contributing to VoltTwin Studio. Please keep changes focused, verify them against the checks below, and match the documentation to the actual behaviour in the codebase.

## Prerequisites

- [Node.js 20+](https://nodejs.org)
- [Python 3.12–3.14](https://www.python.org) (`.python-version` targets `3.14`; `pyproject.toml` requires `>=3.12,<3.15`)
- [uv](https://docs.astral.sh/uv/getting-started/installation/) (`pip install uv` works too)

## Setup and local development

1. Fork and clone the repository, then move into the project directory:

   ```sh
   git clone https://github.com/HARSHCRR/tataproto-1.git
   cd tataproto-1
   ```

2. Install the web and Python dependencies:

   ```sh
   npm ci
   uv sync --frozen
   ```

3. Build the web app:

   ```sh
   npm run build
   ```

4. Start the API server (it serves the built app and supervises solver workers):

   ```sh
   PYBAMM_DISABLE_TELEMETRY=true .venv/bin/python -m uvicorn services.api.main:app --host 127.0.0.1 --port 8766
   ```

   On **Windows** (PowerShell), use:

   ```powershell
   $env:PYBAMM_DISABLE_TELEMETRY = "true"
   .venv\Scripts\python -m uvicorn services.api.main:app --host 127.0.0.1 --port 8766
   ```

5. Open **http://127.0.0.1:8766** in your browser.

- Run a single API process; it manages its own solver workers.
- Local projects and runs are saved in `.volttwin`. Set `VOLTTWIN_DATA_DIR` to use a separate directory.
- For front-end development with hot reload, keep the API server running and start `npm run dev` in a second terminal.
- If you change presets or solver outputs that feed the homepage charts, regenerate the sample snapshot with `.venv/bin/python scripts/home_sample.py apps/web/src/home/studio-sample.json` and review the diff.

## Running checks

Run the checks relevant to your changes from the repository root:

```sh
npm run typecheck                     # TypeScript type check
.venv/bin/python -m pytest -q         # Solver, API, and contract tests
npm run test:layouts                  # Layout geometry checks
npm run test:diagnostics              # Numerical checks behind the results charts
npm run test:credibility              # Comparison and validation checks
npm run test:e2e                      # End-to-end walkthrough in a browser
```

To include the custom comparison flow in the end-to-end test, run:

```sh
VOLTTWIN_CUSTOM_COMPARISON=1 npm run test:e2e
```

## Branch naming

Create a branch from an up-to-date `main` using a short, descriptive prefix:

- `docs/<topic>` for documentation updates (for example, `docs/contributing`)
- `feat/<topic>` for new features
- `fix/<topic>` for bug fixes
- `test/<topic>` for test additions or fixes

## Pull request checklist

- [ ] Branch created from the latest `main` and scoped to one issue or task.
- [ ] `npm run build` and `npm run typecheck` pass (for code changes).
- [ ] `.venv/bin/python -m pytest -q` and applicable `npm run test:*` suites pass (`test:layouts`, `test:diagnostics`, `test:credibility`, `test:e2e`).
- [ ] Documentation (`README.md`, `docs/`) updated if commands, UI sections, or model behaviour changed; documentation-only tasks make no code changes.
- [ ] Pull request description explains what changed and links the issue (for example, `Closes #<number>`).
